import type { StormForecast } from './evaluate';
import type { NoticeLevel, StormHazard } from './levels';

const MINUTE = 60_000;
export const COOLDOWN_MS = 30 * MINUTE;
/** Two checks count as in a row up to this far apart. */
const PAIR_MS = 3 * MINUTE;

/** What the user has been told about storms at one location. */
export interface NoticeState {
  lat: number;
  lon: number;
  /** The highest level told in this event. 0 once the forecast falls below the user's minimum. */
  told: number;
  /** The last notification, whichever event it was for. */
  last: { at: number; level: number } | null;
  previous: { at: number; rawLevel: number } | null;
}

/** The hazards each NWS warning already covers. */
const WARNING_HAZARDS: Record<string, readonly StormHazard[]> = {
  'Tornado Warning': ['hail', 'wind', 'tornado'],
  'Severe Thunderstorm Warning': ['hail', 'wind'],
};

/** Whether an NWS notification the user already got, given by its event, says as much as this forecast. */
function isCovered({ hazard }: StormForecast, notifiedEvents: string[]): boolean {
  return notifiedEvents.some((event) => {
    const covers = WARNING_HAZARDS[event];
    return covers !== undefined && (hazard === null || covers.includes(hazard));
  });
}

/**
 * Whether to notify about this check. An event notifies once, then again only if the level rises. A new event within
 * 30 minutes of the last notification waits, unless it is worse. An unknown level changes nothing.
 */
export function planNotice(
  forecast: StormForecast,
  saved: NoticeState | null,
  minLevel: NoticeLevel,
  notifiedEvents: string[],
): { notify: boolean; state: NoticeState } {
  const { lat, lon, checkedAt: now, level, rawLevel } = forecast;
  const state = saved && saved.lat === lat && saved.lon === lon ? saved : { lat, lon, told: 0, last: null, previous: null };
  if (level === null) return { notify: false, state };

  const next = { ...state, previous: { at: now, rawLevel } };
  if (level < minLevel) return { notify: false, state: { ...next, told: 0 } };
  if (level <= state.told) return { notify: false, state: next };
  if (isCovered(forecast, notifiedEvents)) return { notify: false, state: { ...next, told: level } };

  // PointPerimeter waits for two checks too, but not when it comes back from an unknown level.
  const { previous, last } = state;
  const seenTwice = previous !== null && now - previous.at <= PAIR_MS && previous.rawLevel >= level;
  if (level <= 2 && !seenTwice) return { notify: false, state: next };
  if (last && now - last.at < COOLDOWN_MS && level <= last.level) return { notify: false, state: next };
  return { notify: true, state: { ...next, told: level, last: { at: now, level } } };
}
