import { expect, it } from 'vitest';
import { alertUrl, dashboardUrl, normalizeServer } from '../shared/links';

it.each([
  ['localhost:3000', 'http://localhost:3000'],
  ['http://192.168.1.5:3000/dashboard?x=1', 'http://192.168.1.5:3000'],
  ['weather.example.com/', 'https://weather.example.com'],
  ['javascript:alert(1)', null],
  ['ftp://example.com', null],
  ['', null],
])('normalizeServer(%s)', (input, expected) => {
  expect(normalizeServer(input)).toBe(expected);
});

it('builds the pages the website reads', () => {
  expect(dashboardUrl('https://e.com', { lat: 40.123456, lon: -74 })).toBe('https://e.com/dashboard?location=40.1235,-74.0000');
  expect(alertUrl('https://e.com', 'urn:oid:2.49.0.1', null)).toBe('https://e.com/interactive-map?alertId=urn%3Aoid%3A2.49.0.1');
  expect(alertUrl('https://e.com', 'a', { lat: 40.5, lon: -74 })).toBe('https://e.com/interactive-map?alertId=a&lat=40.5000&lon=-74.0000&zoom=8');
});
