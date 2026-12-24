import { storage } from '#imports';
import { activeAt, type ActiveAlert, type Notified } from './alerts';
import type { Details } from './details';
import type { SavedLocation } from './settings';
import type { StormForecast, StormMemory } from './storm/evaluate';
import { DATA_MAX_AGE_MS } from './storm/limits';
import type { NoticeState } from './storm/notice';
import { addWidgetData, type Weather } from './weather';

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

export const weatherItem = storage.defineItem<Weather | null>('local:weather', {
  fallback: null,
  version: 2,
  migrations: { 2: addWidgetData },
});
export const alertCheckItem = storage.defineItem<AlertCheck | null>('local:alertCheck', { fallback: null });
export const notifiedItem = storage.defineItem<Notified>('local:notified', { fallback: {} });
export const detailsItem = storage.defineItem<Details | null>('local:details', { fallback: null });
export const stormForecastItem = storage.defineItem<StormForecast | null>('local:stormForecast', { fallback: null });
/** Only the worker reads this one. */
export const stormMemoryItem = storage.defineItem<{ storms: StormMemory; notice: NoticeState } | null>('local:stormMemory', { fallback: null });

/** Sent by pages to ask the background worker for newer data. */
export const REFRESH_MESSAGE = 'refresh';
/** The same, with what the Detailed level shows. */
export const REFRESH_DETAILS_MESSAGE = 'refresh-details';

export const DETAILS_REFRESH_MS = 5 * 60 * 1000;
/** Lightning moves quickly, so an older copy is not shown. */
export const DETAILS_OLD_MS = 15 * 60 * 1000;

export const STORM_CHECK_NEAR_MS = 2 * 60 * 1000;
export const STORM_CHECK_FAR_MS = 10 * 60 * 1000;

/** The saved forecast, or null when the next check is overdue, so an old answer never stands in for a new one. */
export function currentForecast(saved: StormForecast | null, location: SavedLocation | null, now: number): StormForecast | null {
  const forecast = forLocation(saved, location);
  if (!forecast) return null;
  const due = forecast.near ? DATA_MAX_AGE_MS : STORM_CHECK_FAR_MS + STORM_CHECK_NEAR_MS;
  return now - forecast.checkedAt <= due ? forecast : null;
}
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
