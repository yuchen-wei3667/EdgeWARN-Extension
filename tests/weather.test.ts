import type { NWSForecastPeriod } from '@edgewarn/web-utils/net';
import { describe, expect, it } from 'vitest';
import { buildWeather, weatherCategory } from '../shared/weather';

const period = (startTime: string, endTime: string, isDaytime: boolean, temperature: number, shortForecast = 'Sunny') =>
  ({ startTime, endTime, isDaytime, temperature, shortForecast, windSpeed: '5 to 10 mph', windDirection: 'NW' }) as NWSForecastPeriod;

const location = { lat: 40.71, lon: -74.01 };
const timeZone = 'America/New_York';
const tonight = period('2026-05-20T18:00:00-04:00', '2026-05-21T06:00:00-04:00', false, 58);
const tomorrow = period('2026-05-21T06:00:00-04:00', '2026-05-21T18:00:00-04:00', true, 90);
const hourly = [
  period('2026-05-20T19:00:00-04:00', '2026-05-20T20:00:00-04:00', false, 70, 'Sunny'),
  period('2026-05-20T20:00:00-04:00', '2026-05-20T21:00:00-04:00', false, 66, 'Partly Cloudy'),
];
const now = Date.parse('2026-05-20T20:30:00-04:00');
const observedAt = (time: string) => ({
  properties: { timestamp: time, textDescription: 'Light Rain', temperature: { value: 20 }, windSpeed: { value: 16.0934 }, windDirection: { value: 180 } },
});
const base = { location, timeZone, daily: [tonight, tomorrow], hourly, observation: null, previous: null, now };

describe('buildWeather', () => {
  it('uses a recent observation', () => {
    const weather = buildWeather({ ...base, observation: observedAt('2026-05-20T20:00:00-04:00') });
    expect(weather).toMatchObject({ temperatureF: 68, conditions: 'Light rain', windFromDeg: 180 });
    expect(weather.windMph).toBeCloseTo(10, 1);
  });

  it('falls back to the current forecast hour when the station is silent', () => {
    const weather = buildWeather({ ...base, observation: observedAt('2026-05-20T12:00:00-04:00') });
    expect(weather).toMatchObject({ temperatureF: 66, conditions: 'Partly cloudy', windMph: 10, windFromDeg: 315 });
  });

  it('keeps this morning’s high in the evening, and never shows tomorrow’s', () => {
    expect(buildWeather(base)).toMatchObject({ highF: null, lowF: 58 });
    const morning = { ...buildWeather(base), highF: 81 };
    expect(buildWeather({ ...base, previous: morning }).highF).toBe(81);
    expect(buildWeather({ ...base, previous: { ...morning, day: '2026-05-19' } }).highF).toBeNull();
    expect(buildWeather({ ...base, previous: { ...morning, lat: 41 } }).highF).toBeNull();
  });
});

describe('weatherCategory', () => {
  it.each([
    ['Mostly cloudy', true, 'cloud'],
    ['Fair', false, 'clear-night'],
    ['Chance rain and snow', true, 'sleet'],
    ['Thunderstorms and rain', true, 'thunder'],
    ['Partly sunny', true, 'partly-cloudy-day'],
    ['', true, 'clear-day'],
  ] as const)('%s', (text, isDay, category) => {
    expect(weatherCategory(text, isDay)).toBe(category);
  });
});
