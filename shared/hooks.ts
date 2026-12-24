import { browser } from '#imports';
import type { WxtStorageItem } from '#imports';
import { useEffect, useMemo, useState } from 'react';
import type { Details } from './details';
import {
  currentForecast,
  DETAILS_OLD_MS,
  DETAILS_REFRESH_MS,
  detailsItem,
  forLocation,
  REFRESH_DETAILS_MESSAGE,
  REFRESH_MESSAGE,
  stormForecastItem,
} from './saved';
import { readSettings, settingsItem, type SavedLocation, type Settings } from './settings';
import type { StormForecast } from './storm/evaluate';

/** A stored value that follows changes made by the worker or another page. Undefined until it is read. */
export function useStored<T>(item: WxtStorageItem<T, Record<string, unknown>>): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    void item.getValue().then(setValue);
    return item.watch(setValue);
  }, [item]);
  return value;
}

export function useSettings(): Settings | undefined {
  const stored = useStored(settingsItem);
  return useMemo(() => stored && readSettings(stored), [stored]);
}

/** The current time, updated as each minute begins. */
export function useMinute(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setTimeout(() => setNow(Date.now()), 60_000 - (Date.now() % 60_000));
    return () => clearTimeout(timer);
  }, [now]);
  return now;
}

/** Whether the tab is in front. */
export function useVisible(): boolean {
  const [visible, setVisible] = useState(!document.hidden);
  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, []);
  return visible;
}

/** Asks the worker for newer data as the page opens, and keeps the Detailed level's data fresh while someone can see it. */
export function useRefresh(detailed: boolean | undefined): void {
  const visible = useVisible();
  useEffect(() => {
    if (detailed === undefined) return;
    void browser.runtime.sendMessage(detailed ? REFRESH_DETAILS_MESSAGE : REFRESH_MESSAGE);
    if (!detailed || !visible) return;
    const timer = setInterval(() => void browser.runtime.sendMessage(REFRESH_DETAILS_MESSAGE), DETAILS_REFRESH_MS);
    return () => clearInterval(timer);
  }, [detailed, visible]);
}

/** Saved details and storm forecast for the location, or null where there is nothing recent enough to show. */
export function useExtras(location: SavedLocation | null, now: number): { details: Details | null; forecast: StormForecast | null } {
  const details = forLocation(useStored(detailsItem) ?? null, location);
  const forecast = currentForecast(useStored(stormForecastItem) ?? null, location, now);
  return { details: details && now - details.fetchedAt < DETAILS_OLD_MS ? details : null, forecast };
}
