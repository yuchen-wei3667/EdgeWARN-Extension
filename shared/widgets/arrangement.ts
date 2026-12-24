export const LEVELS = [
  { value: 'simple', label: 'Simple' },
  { value: 'standard', label: 'Standard' },
  { value: 'detailed', label: 'Detailed' },
] as const;
export type Level = (typeof LEVELS)[number]['value'];

/** Every widget, in its default order, with the first level that has it. Higher levels have it too. */
export const WIDGETS = [
  { id: 'now', label: 'Temperature and conditions', from: 'simple' },
  { id: 'range', label: 'Today’s high and low', from: 'simple' },
  { id: 'storm', label: 'Nearest approaching storm', from: 'detailed' },
  { id: 'feels', label: 'Feels like', from: 'standard' },
  { id: 'wind', label: 'Wind', from: 'standard' },
  { id: 'rain', label: 'Rain chance', from: 'standard' },
  { id: 'dewpoint', label: 'Dew point', from: 'detailed' },
  { id: 'humidity', label: 'Humidity', from: 'detailed' },
  { id: 'pressure', label: 'Pressure', from: 'detailed' },
  { id: 'gusts', label: 'Gusts', from: 'detailed' },
  { id: 'lightning', label: 'Nearby lightning', from: 'detailed' },
  { id: 'outlook', label: 'Severe weather outlook', from: 'detailed' },
  { id: 'hours', label: 'Next 12 hours', from: 'standard' },
  { id: 'chart', label: '48-hour chart', from: 'detailed' },
  { id: 'week', label: '7-day forecast', from: 'detailed' },
] as const satisfies readonly { id: string; label: string; from: Level }[];
export type WidgetId = (typeof WIDGETS)[number]['id'];

/** One widget in the user's order. */
export interface Placed {
  id: WidgetId;
  shown: boolean;
}

export type Arrangements = Partial<Record<Level, Placed[]>>;

const rank = (level: Level) => LEVELS.findIndex(({ value }) => value === level);

export const widgetLabel = (id: WidgetId) => WIDGETS.find((widget) => widget.id === id)!.label;

/** The level's widgets in the user's order. Widgets added since they saved it come last; ones since removed are dropped. */
export function arrangement(level: Level, saved: Arrangements): Placed[] {
  const available = WIDGETS.filter(({ from }) => rank(from) <= rank(level)).map(({ id }) => id);
  const kept = (saved[level] ?? []).filter(({ id }) => available.includes(id));
  const added = available.filter((id) => !kept.some((placed) => placed.id === id));
  return [...kept, ...added.map((id) => ({ id, shown: true }))];
}

export function moved<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
