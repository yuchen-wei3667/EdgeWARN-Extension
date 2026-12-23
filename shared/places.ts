import { fetchWithTimeout } from '@edgewarn/web-utils/net';
import type { SavedLocation } from './settings';
import { nws } from './weather';

const COORDINATES = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/;

/** NWS takes 4 decimals, about 11 m. */
const round = (value: number) => Number(value.toFixed(4));

export function parseCoordinates(text: string): { lat: number; lon: number } | null {
  const match = text.trim().match(COORDINATES);
  if (!match) return null;
  const lat = round(Number(match[1]));
  const lon = round(Number(match[2]));
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}

/** Places matching a name, from the chosen EdgeWARN site. */
export async function searchPlaces(server: string, query: string): Promise<SavedLocation[]> {
  const response = await fetchWithTimeout(`${server}/api/geocode?q=${encodeURIComponent(query)}`);
  if (!response.ok) throw new Error(`Place search failed (${response.status})`);
  const rows = (await response.json()) as { label: string; detail: string | null; lat: string; lon: string }[];
  return rows.map(({ label, detail, lat, lon }) => ({
    name: detail ? `${label}, ${detail}` : label,
    lat: round(Number(lat)),
    lon: round(Number(lon)),
  }));
}

/** The point with NWS's name for it. Throws when NWS has no forecast there, which is everywhere outside the US. */
export async function describePoint({ lat, lon }: { lat: number; lon: number }): Promise<SavedLocation> {
  const point = await nws.getPoint(lat, lon);
  const { city, state } = point.properties.relativeLocation.properties;
  return { lat, lon, name: `${city}, ${state}` };
}

/** Whether a failed NWS request means the point is outside its area, not that NWS is down. */
export const isOutsideNws = (error: unknown) => error instanceof Error && /\((400|404)\)/.test(error.message);
