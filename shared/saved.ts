import { storage } from '#imports';
import { activeAt, type ActiveAlert, type Notified } from './alerts';
import type { SavedLocation } from './settings';
import type { Weather } from './weather';

/** The last NWS alert check. Written by the background worker, read by every page. */
export interface AlertCheck {
  lat: number;
  lon: number;
  /** The last check that worked; null when none has. */
  checkedAt: number | null;
  /** The newest attempt failed, so `alerts` may be out of date. */
  failed: boolean;
  alerts: ActiveAlert[];
}

export const weatherItem = storage.defineItem<Weather | null>('local:weather', { fallback: null });
export const alertCheckItem = storage.defineItem<AlertCheck | null>('local:alertCheck', { fallback: null });
export const notifiedItem = storage.defineItem<Notified>('local:notified', { fallback: {} });

/** Sent by pages to ask the background worker for newer data. */
export const REFRESH_MESSAGE = 'refresh';

export const WEATHER_REFRESH_MS = 15 * 60 * 1000;
const WEATHER_OLD_MS = 45 * 60 * 1000;
const ALERTS_OLD_MS = 5 * 60 * 1000;

/** Saved data, unless it belongs to a location the user has since changed. */
export function forLocation<T extends { lat: number; lon: number }>(data: T | null, location: SavedLocation | null): T | null {
  return data && location && data.lat === location.lat && data.lon === location.lon ? data : null;
}

export const isWeatherOld = (weather: Weather, now: number) => now - weather.fetchedAt > WEATHER_OLD_MS;

export const timeText = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

/** Whether alerts are being checked, in words. `ok` is false whenever a lack of alerts would not mean all-clear. */
export function alertStatus(location: SavedLocation | null, saved: AlertCheck | null, now: number): { ok: boolean; text: string } {
  if (!location) return { ok: false, text: 'Set a location to start NWS alerts.' };
  const check = forLocation(saved, location);
  if (!check) return { ok: false, text: 'Checking NWS alerts.' };
  if (check.checkedAt === null) return { ok: false, text: 'Can’t reach the National Weather Service. Alerts haven’t been checked.' };
  const time = timeText(check.checkedAt);
  if (check.failed || now - check.checkedAt > ALERTS_OLD_MS) {
    return { ok: false, text: `Can’t check NWS alerts. Last checked at ${time}.` };
  }
  const count = activeAt(check.alerts, now).length;
  if (count === 0) return { ok: true, text: `No active NWS alerts. Checked at ${time}.` };
  return { ok: true, text: `${count} active NWS ${count === 1 ? 'alert' : 'alerts'}. Checked at ${time}.` };
}
