import type { NWSAlertFeature } from '@edgewarn/web-utils/alerts';
import type { ProbSevereObject, ProbSevereSnapshot } from '@edgewarn/web-utils/mrms';
import { describe, expect, it } from 'vitest';
import type { Window } from '../shared/mrms/window';
import { extendTracks, toWarning } from '../shared/storm/convert';
import { evaluateStorms, type StormForecast, type StormInputs, type StormMemory } from '../shared/storm/evaluate';
import { planNotice, type NoticeState } from '../shared/storm/notice';
import { EXPERIMENTAL, noticeText } from '../shared/storm/text';

const MINUTE = 60_000;
const NOW = Date.parse('2026-05-20T20:00:00Z');
const home = { lat: 35, lon: -97 };

/** A 20 km square storm `km` west of home, moving east at 20 m/s unless told otherwise. */
function storm(km: number, properties: Partial<ProbSevereObject> = {}): ProbSevereObject {
  const lon = home.lon - km / 91.1;
  const half = 0.1;
  return {
    id: '1',
    probSevere: 90,
    probHail: 90,
    probWind: 20,
    probTor: 2,
    ring: [[lon - half, 34.9], [lon + half, 34.9], [lon + half, 35.1], [lon - half, 35.1], [lon - half, 34.9]],
    centroid: { lat: 35, lon },
    sizeKm2: 400,
    motionEastMs: 20,
    motionSouthMs: 0,
    meshIn: 1,
    attributes: {},
    ...properties,
  };
}

const snapshot = (objects: ProbSevereObject[], at: number): ProbSevereSnapshot =>
  ({ version: 'v3', product: 'ProbSevere 3.0', validMs: at, productionMs: at, objects });

const mesh = (at: number): Window => ({
  grid: { ni: 7000, nj: 3500, lat1: 54.995, lon1: 230.005, di: 0.01, dj: 0.01, refTime: new Date(at).toISOString() } as Window['grid'],
  rows: [1990, 1991],
  cols: [3300, 3301],
  data: new Float32Array(4),
});

const inputs = (objects: ProbSevereObject[], at: number, changes: Partial<StormInputs> = {}): StormInputs =>
  ({ storms: snapshot(objects, at), mesh: mesh(at), warnings: [], ...changes });

/** Checks every 2 minutes as the storm moves in from `km` away. */
function watch(checks: number, km: number, properties: Partial<ProbSevereObject> = {}) {
  let memory: StormMemory | null = null;
  const forecasts: StormForecast[] = [];
  for (let check = 0; check < checks; check += 1) {
    const now = NOW + check * 2 * MINUTE;
    const result = evaluateStorms(inputs([storm(km - check * 2.4, properties)], now), memory, home, now);
    memory = result.memory;
    forecasts.push(result.forecast);
  }
  return forecasts;
}

function warning(event: string, parameters: Record<string, string[]> = {}): NWSAlertFeature {
  return {
    id: event,
    geometry: { type: 'Polygon', coordinates: [[[-97.5, 34.5], [-96.5, 34.5], [-96.5, 35.5], [-97.5, 35.5], [-97.5, 34.5]]] },
    properties: { event, status: 'Actual', messageType: 'Alert', expires: new Date(NOW + 40 * MINUTE).toISOString(), parameters },
  } as unknown as NWSAlertFeature;
}

describe('evaluateStorms', () => {
  it('waits for a second check, then gives the hazard, chance and arrival', () => {
    const [first, second] = watch(2, 45);
    expect(first).toMatchObject({ level: 0, rawLevel: 2 });
    expect(second).toMatchObject({ level: 2, hazard: 'hail', confirmed: false, warning: null, near: true });
    expect(second!.chance).toBeGreaterThan(0.3);
    const minutes = (second!.arrivesAt! - second!.checkedAt) / MINUTE;
    expect(minutes).toBeGreaterThan(15);
    expect(minutes).toBeLessThan(40);
  });

  it('is clear when the storm moves away', () => {
    expect(watch(3, 60, { motionEastMs: -20 }).at(-1)).toMatchObject({ level: 0, nearest: null });
  });

  it('finds the nearest storm moving closer', () => {
    const far = storm(100, { id: '2' });
    const { forecast } = evaluateStorms(inputs([far, storm(50), storm(20, { id: '3', motionEastMs: -20 })], NOW), null, home, NOW);
    expect(Math.round(forecast.nearest!.miles)).toBe(31);
    expect(Math.round(forecast.nearest!.bearingDeg)).toBe(270);
  });

  it.each([
    ['storm data is missing', { storms: null }],
    ['hail data is missing', { mesh: null }],
    ['NWS warnings are missing', { warnings: null }],
    ['storm data is over 6 minutes old', { storms: snapshot([], NOW - 7 * MINUTE) }],
    ['hail data is over 6 minutes old', { mesh: mesh(NOW - 7 * MINUTE) }],
    ['a nearby storm has no chances', { storms: snapshot([storm(50, { probTor: null })], NOW) }],
  ])('is unknown, not clear, when %s', (_, changes) => {
    expect(evaluateStorms(inputs([], NOW), null, home, NOW).forecast.level).toBe(0);
    expect(evaluateStorms(inputs([], NOW, changes), null, home, NOW).forecast.level).toBeNull();
  });

  it('is unknown when data goes old after a real threat', () => {
    const now = NOW + 4 * MINUTE;
    const first = evaluateStorms(inputs([storm(45)], NOW), null, home, NOW);
    const second = evaluateStorms(inputs([storm(43)], NOW + 2 * MINUTE), first.memory, home, NOW + 2 * MINUTE);
    expect(second.forecast.level).toBe(2);
    expect(evaluateStorms(inputs([], now, { storms: null }), second.memory, home, now).forecast.level).toBeNull();
  });

  it('takes its level from an NWS warning over the location', () => {
    const check = (event: string) => evaluateStorms(inputs([], NOW, { warnings: [warning(event)] }), null, home, NOW).forecast;
    expect(check('Severe Thunderstorm Warning')).toMatchObject({ level: 3, warning: 'Severe Thunderstorm Warning', hazard: null });
    expect(check('Tornado Warning')).toMatchObject({ level: 4, warning: 'Tornado Warning' });
    expect(noticeText(check('Tornado Warning')).label).toBeNull();
  });

  it('reaches Warning at once when NWS confirms the storm', () => {
    // The warning covers the storm but not the location.
    const upstream = warning('Severe Thunderstorm Warning', { hailThreat: ['OBSERVED'] });
    (upstream.geometry as unknown as { coordinates: number[][][] }).coordinates = [[[-97.8, 34.8], [-97.2, 34.8], [-97.2, 35.2], [-97.8, 35.2], [-97.8, 34.8]]];
    const { forecast } = evaluateStorms(inputs([storm(35)], NOW, { warnings: [upstream] }), null, home, NOW);
    expect(forecast).toMatchObject({ level: 3, confirmed: true, hazard: 'hail', warning: null });
    expect(noticeText(forecast).label).toBe(EXPERIMENTAL);
  });

  it('starts over when the location changes', () => {
    const { memory } = evaluateStorms(inputs([storm(45)], NOW), null, home, NOW);
    const moved = evaluateStorms(inputs([], NOW), memory, { lat: 40, lon: -90 }, NOW);
    expect(moved.memory.tracks).toEqual({});
  });
});

describe('converters', () => {
  it('keeps six positions, and restarts after a gap', () => {
    let tracks = {};
    for (let check = 0; check < 8; check += 1) tracks = extendTracks(tracks, [storm(50)], NOW + check * 2 * MINUTE);
    expect((tracks as Record<string, unknown[]>)['1']).toHaveLength(6);
    expect(extendTracks(tracks, [storm(50)], NOW + 60 * MINUTE)['1']).toHaveLength(1);
    expect(extendTracks(tracks, [], NOW + 20 * MINUTE)).toEqual({});
  });

  it('reads the tags of a real warning', () => {
    const product = toWarning(warning('Severe Thunderstorm Warning', {
      VTEC: ['/O.CON.KTAE.SV.W.0392.000000T0000Z-261223T1700Z/'],
      windThreat: ['OBSERVED'],
      maxWindGust: ['60 MPH'],
      maxHailSize: ['Up to .75'],
    }));
    expect(product).toMatchObject({ key: 'KTAE.SV.W.0392', phen: 'SV', sig: 'W', action: 'CON', windThreat: 'OBSERVED', maxWindGustMph: 60, maxHailSizeIn: 0.75 });
  });
});

describe('planNotice', () => {
  const at = (minutes: number, level: StormForecast['level'], changes: Partial<StormForecast> = {}): StormForecast =>
    ({ ...home, checkedAt: NOW + minutes * MINUTE, level, rawLevel: level ?? 0, hazard: 'hail', warning: null, confirmed: false, stormId: '1', chance: 0.4, arrivesAt: null, dataTime: NOW, nearest: null, near: true, ...changes });

  /** The minutes at which a run of checks notifies. */
  function notices(checks: StormForecast[], min: 1 | 2 | 3 | 4 = 2, events: string[] = []): number[] {
    let state: NoticeState | null = null;
    return checks.filter((check) => {
      const plan = planNotice(check, state, min, events);
      state = plan.state;
      return plan.notify;
    }).map(({ checkedAt }) => (checkedAt - NOW) / MINUTE);
  }

  it('needs two checks in a row for Caution, and none for Warning', () => {
    expect(notices([at(0, 2)])).toEqual([]);
    expect(notices([at(0, 2), at(2, 2)])).toEqual([2]);
    expect(notices([at(0, 2), at(4, 2)])).toEqual([]);
    expect(notices([at(0, 3)])).toEqual([0]);
  });

  it('notifies once for an event, then only when the level rises', () => {
    expect(notices([at(0, 2), at(2, 2), at(4, 2), at(6, 3), at(8, 3), at(10, 4), at(12, 3), at(40, 3), at(42, 3)])).toEqual([2, 6, 10]);
  });

  it('holds a new event for 30 minutes, unless it is worse', () => {
    const first = [at(0, 2), at(2, 2), at(4, 0)];
    expect(notices([...first, at(10, 2), at(12, 2)])).toEqual([2]);
    expect(notices([...first, at(30, 2), at(32, 2)])).toEqual([2, 32]);
    expect(notices([...first, at(10, 3)])).toEqual([2, 10]);
  });

  it('stays below the user’s minimum', () => {
    expect(notices([at(0, 2), at(2, 2)], 3)).toEqual([]);
    expect(notices([at(0, 1), at(2, 1)], 1)).toEqual([2]);
  });

  it('is silent when an NWS notification covers the hazard', () => {
    const svr = ['Severe Thunderstorm Warning'];
    expect(notices([at(0, 3)], 2, svr)).toEqual([]);
    expect(notices([at(0, 4, { hazard: 'tornado' })], 2, svr)).toEqual([0]);
    expect(notices([at(0, 4, { hazard: 'tornado' })], 2, ['Tornado Warning'])).toEqual([]);
    expect(notices([at(0, 3)], 2, ['Flood Watch'])).toEqual([0]);
  });

  it('does not end the event when the forecast is unknown', () => {
    expect(notices([at(0, 2), at(2, 2), at(4, null), at(40, 2), at(42, 2)])).toEqual([2]);
  });
});
