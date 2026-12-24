import { describe, expect, it } from 'vitest';
import { outlookAt } from '../shared/details';
import { compassName, distanceText, pressureText, speedText, temperatureText } from '../shared/units';
import { arrangement, moved } from '../shared/widgets/arrangement';

const us = { temperature: 'F', wind: 'mph' } as const;
const metric = { temperature: 'C', wind: 'km/h' } as const;

describe('arrangement', () => {
  it('starts with every widget of the level', () => {
    expect(arrangement('simple', {}).map(({ id }) => id)).toEqual(['now', 'range']);
    expect(arrangement('standard', {}).map(({ id }) => id)).toEqual(['now', 'range', 'feels', 'wind', 'rain', 'hours']);
    expect(arrangement('detailed', {})).toHaveLength(15);
  });

  it('keeps the user’s order, adds new widgets last and drops ones it no longer knows', () => {
    const saved = { standard: [{ id: 'wind', shown: false }, { id: 'gone', shown: true }, { id: 'now', shown: true }] } as never;
    const placed = arrangement('standard', saved);
    expect(placed.map(({ id }) => id)).toEqual(['wind', 'now', 'range', 'feels', 'rain', 'hours']);
    expect(placed[0]!.shown).toBe(false);
  });

  it('moves an item both ways', () => {
    expect(moved(['a', 'b', 'c'], 0, 2)).toEqual(['b', 'c', 'a']);
    expect(moved(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
  });
});

describe('units', () => {
  it('converts for display', () => {
    expect([temperatureText(41, us), temperatureText(41, metric), temperatureText(31.5, metric)]).toEqual(['41°', '5°', '0°']);
    expect([speedText(10, us), speedText(10, metric), speedText(10, { ...us, wind: 'kts' })]).toEqual(['10 mph', '16 km/h', '9 kt']);
    expect([distanceText(10, us), distanceText(10, metric), distanceText(0.2, us)]).toEqual(['10 mi', '16 km', '1 mi']);
    expect([pressureText(1013.25, us), pressureText(1013.25, metric)]).toEqual(['29.92 inHg', '1013 hPa']);
    expect([compassName(0), compassName(350), compassName(-45), compassName(200)]).toEqual(['north', 'north', 'northwest', 'south']);
  });
});

describe('outlookAt', () => {
  const box = (LABEL: string, half: number) => ({
    type: 'Feature',
    properties: { LABEL, EXPIRE_ISO: '2026-05-21T12:00:00Z' },
    geometry: { type: 'Polygon', coordinates: [[[-half, -half], [half, -half], [half, half], [-half, half], [-half, -half]]] },
  });
  const areas = { type: 'FeatureCollection', features: [box('TSTM', 9), box('SLGT', 3), box('MRGL', 6)] } as never;
  const now = Date.parse('2026-05-20T20:00:00Z');

  it('gives the highest risk over the point', () => {
    expect(outlookAt({ lat: 1, lon: 1 }, areas, now).risk).toBe('Slight risk');
    expect(outlookAt({ lat: 5, lon: 5 }, areas, now).risk).toBe('Marginal risk');
    expect(outlookAt({ lat: 20, lon: 5 }, areas, now).risk).toBe('None');
  });

  it('refuses an expired outlook', () => {
    expect(() => outlookAt({ lat: 1, lon: 1 }, areas, now + 24 * 3_600_000)).toThrow();
  });
});
