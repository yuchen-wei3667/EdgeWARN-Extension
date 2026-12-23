import type { WxtStorageItem } from '#imports';
import { useEffect, useMemo, useState } from 'react';
import { readSettings, settingsItem, type Settings } from './settings';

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
