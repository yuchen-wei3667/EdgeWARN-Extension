import type { NWSAlertFeature } from '@edgewarn/web-utils/alerts';
import type { LonLat, NwsProduct, ProbSevere, StormObjectInput } from '@edgewarn/web-utils/forecast';
import type { ProbSevereObject } from '@edgewarn/web-utils/mrms';

/** Where a storm has been, oldest first. */
export type Track = { time: number; lat: number; lon: number }[];
export type Tracks = Record<string, Track>;

/** PointPerimeter fits a storm's motion error over this many positions. */
const TRACK_POINTS = 6;
/** ProbSevere reuses IDs, so a storm unseen for this long is treated as a new one. */
const TRACK_GAP_MS = 15 * 60_000;

/** Adds one snapshot's positions, and drops storms that are gone. */
export function extendTracks(tracks: Tracks, objects: ProbSevereObject[], time: number): Tracks {
  return Object.fromEntries(objects.map(({ id, centroid }) => {
    const past = (tracks[id] ?? []).filter((point) => point.time < time);
    const continues = past.length > 0 && time - past.at(-1)!.time <= TRACK_GAP_MS;
    return [id, [...(continues ? past : []), { time, ...centroid }].slice(-TRACK_POINTS)];
  }));
}

/** A storm as PointPerimeter takes it, or null when a value it needs is missing. */
export function toStorm(object: ProbSevereObject, track: Track): { storm: StormObjectInput; chances: ProbSevere } | null {
  const { id, centroid, ring, motionEastMs, motionSouthMs, probHail, probWind, probTor, probSevere } = object;
  if (motionEastMs === null || motionSouthMs === null || probHail === null || probWind === null || probTor === null) return null;
  return {
    storm: {
      id,
      lineageRoot: id,
      lat: centroid.lat,
      lon: centroid.lon,
      polygon: ring,
      uMs: motionEastMs,
      vMs: -motionSouthMs,
      track,
    },
    chances: {
      hail: probHail / 100,
      wind: probWind / 100,
      tornado: probTor / 100,
      any: (probSevere ?? Math.max(probHail, probWind, probTor)) / 100,
    },
  };
}

const VTEC = /\/[A-Z]\.([A-Z]{3})\.([A-Z]{4}\.([A-Z]{2})\.([A-Z])\.\d{4})\./;

/** The first number in a tag such as "60 MPH" or "Up to .75". */
const tagNumber = (text: string | null) => {
  const match = text?.match(/\d*\.?\d+/);
  return match ? Number(match[0]) : null;
};

/** A tornado or severe thunderstorm warning as PointPerimeter takes it. */
export function toWarning(feature: NWSAlertFeature): NwsProduct {
  const properties = feature.properties as NWSAlertFeature['properties'] & {
    parameters?: Record<string, string[] | undefined>;
    geocode?: { UGC?: string[] };
  };
  const tag = (name: string) => properties.parameters?.[name]?.[0] ?? null;
  const vtec = tag('VTEC')?.match(VTEC);
  const geometry = feature.geometry as { type: string; coordinates: LonLat[][] } | null;
  return {
    key: vtec?.[2] ?? feature.id,
    event: properties.event,
    phen: vtec?.[3] ?? (properties.event === 'Tornado Warning' ? 'TO' : 'SV'),
    sig: vtec?.[4] ?? 'W',
    action: vtec?.[1] ?? 'NEW',
    expires: Date.parse(properties.expires),
    polygon: geometry?.type === 'Polygon' ? (geometry.coordinates[0] ?? null) : null,
    ugc: properties.geocode?.UGC ?? [],
    tornadoDetection: tag('tornadoDetection'),
    tornadoDamageThreat: tag('tornadoDamageThreat'),
    thunderstormDamageThreat: tag('thunderstormDamageThreat'),
    flashFloodDetection: null,
    flashFloodDamageThreat: null,
    hailThreat: tag('hailThreat'),
    windThreat: tag('windThreat'),
    maxWindGustMph: tagNumber(tag('maxWindGust')),
    maxHailSizeIn: tagNumber(tag('maxHailSize')),
  };
}
