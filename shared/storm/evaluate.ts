import type { NWSAlertFeature } from '@edgewarn/web-utils/alerts';
import {
  buildCycleContext,
  F16_MISSING,
  f16bits,
  FIELDS,
  latLonGrid,
  PointPerimeter,
  resumeOrFresh,
  validatePolicy,
  type FieldInput,
  type HazardResult,
  type PerimeterState,
  type ProbSevere,
  type StormObjectInput,
} from '@edgewarn/web-utils/forecast';
import { calculateBearing, distanceMiles } from '@edgewarn/web-utils/geo';
import type { ProbSevereObject, ProbSevereSnapshot } from '@edgewarn/web-utils/mrms';
import { westLongitude, type Window } from '../mrms/window';
import { extendTracks, toStorm, toWarning, type Tracks } from './convert';
import type { StormHazard } from './levels';

const MINUTE = 60_000;
/** With a storm this close the forecast runs every 2 minutes, otherwise every 10. */
export const NEAR_KM = 300;
const MILE_KM = 1.609344;
const SITE = { coreMi: 5, ugc: [], rfc: null, reachId: null, reachGeometry: null, floodplain: false, gaugeIds: [], city100kKm: null };

const policy = validatePolicy();

export interface Point {
  lat: number;
  lon: number;
}

/** What one check read. Null is an input that could not be read. */
export interface StormInputs {
  storms: ProbSevereSnapshot | null;
  /** Hail size around the location. */
  mesh: Window | null;
  /** Every active tornado and severe thunderstorm warning in the country. */
  warnings: NWSAlertFeature[] | null;
}

/** Carried from one check to the next. */
export interface StormMemory {
  lat: number;
  lon: number;
  perimeter: PerimeterState | null;
  tracks: Tracks;
}

export interface StormForecast {
  lat: number;
  lon: number;
  checkedAt: number;
  /** 0 Clear to 4 Emergency. Null is unknown, which is never shown as clear. */
  level: 0 | 1 | 2 | 3 | 4 | null;
  /** This check's own level, before PointPerimeter waits for a second check or holds an old one. */
  rawLevel: number;
  /** The most dangerous hazard. Null when only an NWS warning set the level. */
  hazard: StormHazard | null;
  /** The NWS warning that set the level, when EdgeWARN alone would have set a lower one. */
  warning: string | null;
  confirmed: boolean;
  /** ProbSevere's ID for the storm behind the level. */
  stormId: string | null;
  /** Chance, 0 to 1, that the hazard reaches the location within 60 minutes. */
  chance: number | null;
  /** Epoch ms. */
  arrivesAt: number | null;
  /** The time of the oldest storm or radar data used. */
  dataTime: number | null;
  nearest: ApproachingStorm | null;
  /** A storm is close enough to check every 2 minutes. */
  near: boolean;
}

export interface ApproachingStorm {
  miles: number;
  bearingDeg: number;
  /** Chance, 0 to 1, that the storm itself is severe within 60 minutes. */
  severe: number | null;
}

function hailField({ grid, rows, cols, data }: Window): FieldInput {
  // Half a million cells, nearly all of them 0 or NOAA's -1 for no hail, so only the rest go through the slow conversion.
  const packed = new Uint16Array(data.length);
  for (let cell = 0; cell < data.length; cell += 1) {
    const size = data[cell]!;
    if (size > 0) packed[cell] = f16bits(size);
    else if (Number.isNaN(size)) packed[cell] = F16_MISSING;
  }
  return {
    grid: latLonGrid({ lat0: grid.lat1, lon0: westLongitude(grid.lon1), dLat: -grid.dj, dLon: grid.di, rows: grid.nj, cols: grid.ni }),
    encoding: FIELDS.mesh,
    validTime: Date.parse(grid.refTime),
    tiles: [{ row0: rows[0], col0: cols[0], rows: rows[1] - rows[0] + 1, cols: cols[1] - cols[0] + 1, data: packed }],
  };
}

function nearestApproaching(storms: ProbSevereObject[], { lat, lon }: Point): ApproachingStorm | null {
  let nearest: ApproachingStorm | null = null;
  for (const { centroid, motionEastMs, motionSouthMs, probSevere } of storms) {
    const miles = distanceMiles(lat, lon, centroid.lat, centroid.lon);
    if (nearest && miles >= nearest.miles) continue;
    const towardEast = (lon - centroid.lon) * Math.cos((lat * Math.PI) / 180);
    const towardNorth = lat - centroid.lat;
    if (towardEast * (motionEastMs ?? 0) - towardNorth * (motionSouthMs ?? 0) <= 0) continue;
    nearest = { miles, bearingDeg: calculateBearing(lat, lon, centroid.lat, centroid.lon), severe: probSevere === null ? null : probSevere / 100 };
  }
  return nearest;
}

const ageS = (time: number | null, now: number) => (time === null ? Infinity : Math.max(0, now - time) / 1000);

/** One check of one location. Same inputs and memory, same answer. */
export function evaluateStorms(
  { storms, mesh, warnings }: StormInputs,
  saved: StormMemory | null,
  { lat, lon }: Point,
  now: number,
): { forecast: StormForecast; memory: StormMemory } {
  const memory = saved && saved.lat === lat && saved.lon === lon ? saved : { lat, lon, perimeter: null, tracks: {} };
  const stormTime = storms?.validMs ?? null;
  const meshTime = mesh ? Date.parse(mesh.grid.refTime) : null;
  const close = (storms?.objects ?? []).filter(({ centroid }) => distanceMiles(lat, lon, centroid.lat, centroid.lon) * MILE_KM <= NEAR_KM);
  const tracks = stormTime === null ? memory.tracks : extendTracks(memory.tracks, close, stormTime);

  const objects: StormObjectInput[] = [];
  const probSevere: Record<string, ProbSevere> = {};
  let incomplete = false;
  for (const object of close) {
    const converted = toStorm(object, tracks[object.id]!);
    if (!converted) {
      incomplete = true;
      continue;
    }
    objects.push(converted.storm);
    probSevere[object.id] = converted.chances;
  }

  const site = { siteId: 'saved', lat, lon, ...SITE };
  const context = buildCycleContext(
    { fields: mesh ? { mesh: hailField(mesh) } : {}, sprFrames: [] },
    {
      cycleTime: now,
      ages: {
        storm_objects: ageS(stormTime, now),
        probsevere: ageS(stormTime, now),
        mrms: ageS(meshTime, now),
        cap: warnings ? 0 : Infinity,
      },
      objects,
      probSevere,
      nws: (warnings ?? []).map(toWarning),
      glm: [],
      gauges: {},
      gusts: [],
      lsrs: [],
      rrfs: null,
      abi: null,
    },
    [site],
    policy,
  );
  const { threat, next } = new PointPerimeter(site, context, resumeOrFresh(memory.perimeter, now, policy), policy).evaluate();
  // The other hazards, and the site's overall level, lack their inputs.
  const result = threat.hazards.find(({ hazard }) => hazard === 'convective')!;

  return {
    forecast: {
      lat,
      lon,
      checkedAt: now,
      rawLevel: result.engineLevel ?? 0,
      ...readLevel(result, stormTime, warnings !== null && !incomplete),
      dataTime: stormTime === null || meshTime === null ? null : Math.min(stormTime, meshTime),
      nearest: nearestApproaching(close, { lat, lon }),
      near: close.length > 0,
    },
    memory: { lat, lon, perimeter: next, tracks },
  };
}

function readLevel(result: HazardResult, stormTime: number | null, complete: boolean) {
  const { level, engineLevel, pSite, etaMin, drivers, certainty } = result;
  const unknown = { level: null, hazard: null, warning: null, confirmed: false, stormId: null, chance: null, arrivesAt: null };
  // Old storm data gives no answer, even where PointPerimeter would hold an earlier level.
  if (engineLevel === null || level === null || (level === 0 && !complete)) return unknown;
  const confirmedBy = drivers.find(({ name }) => name === 'confirmed');
  const floor = drivers.find(({ name }) => name === 'nws_floor');
  const fromWarning = floor !== undefined && level > engineLevel && result.source.includes('NWS');
  const hazard = (confirmedBy ?? drivers.find(({ name }) => name === 'p_object'))?.sub ?? null;
  return {
    level,
    hazard: level > 0 && engineLevel > 0 ? hazard : null,
    warning: fromWarning ? String(floor.value).replace(/ \(.*/, '') : null,
    confirmed: engineLevel >= 3 && certainty === 'OBSERVED',
    stormId: result.stormId,
    chance: pSite,
    // PointPerimeter counts from the storm positions it was given, which are a few minutes old.
    arrivesAt: etaMin === null || stormTime === null ? null : stormTime + etaMin * MINUTE,
  };
}
