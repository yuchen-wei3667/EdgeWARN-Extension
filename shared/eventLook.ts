import { getEventColors } from '@edgewarn/web-utils/alerts';
import {
  CloudFog,
  CloudLightning,
  Flame,
  Snowflake,
  ThermometerSnowflake,
  ThermometerSun,
  Tornado,
  TriangleAlert,
  Waves,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { ActiveAlert } from './alerts';
import { contrast, mix, rgbString, type Rgb } from './horizon/color';

const BLACK: Rgb = [0, 0, 0];
const WHITE: Rgb = [255, 255, 255];
/** Body text on a filled card needs this much. */
const READABLE = 4.5;
/** Colours this close to working with white are deepened until they do; paler ones take black text instead. */
const NEARLY_READABLE = 3.5;

/** First match wins, so the more specific hazard comes first: "Extreme Cold" before "Wind", "Coastal Flood" as water. */
const ICONS: [RegExp, LucideIcon][] = [
  [/tornado/i, Tornado],
  [/thunderstorm|lightning/i, CloudLightning],
  [/flood|surf|rip current|tsunami|surge|seiche|marine|small craft|hydrologic/i, Waves],
  [/cold|chill/i, ThermometerSnowflake],
  [/snow|winter|blizzard|ice|freez|frost|sleet|avalanche/i, Snowflake],
  [/heat/i, ThermometerSun],
  [/fire|red flag/i, Flame],
  [/fog|smoke|dust|ash|air/i, CloudFog],
  [/wind|gale|hurricane|typhoon|tropical|storm/i, Wind],
];

export const eventIcon = (event: string): LucideIcon => ICONS.find(([pattern]) => pattern.test(event))?.[1] ?? TriangleAlert;

function parseHex(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** The event's official NWS colour as a fill, and the text colour that reads on it. */
export function eventColors({ event, severity }: Pick<ActiveAlert, 'event' | 'severity'>): { fill: Rgb; ink: Rgb } {
  let fill = parseHex(getEventColors(event, severity).border);
  if (contrast(fill, WHITE) < NEARLY_READABLE) return { fill, ink: BLACK };
  while (contrast(fill, WHITE) < READABLE) fill = mix(fill, BLACK, 0.02);
  return { fill, ink: WHITE };
}

export function eventStyle(alert: ActiveAlert) {
  const { fill, ink } = eventColors(alert);
  return { '--event': rgbString(fill), '--event-ink': rgbString(ink) } as React.CSSProperties;
}
