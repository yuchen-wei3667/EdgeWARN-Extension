import type { WeatherCategory } from './theme';
import { clamp, oppositeAltitude, pathFraction, type SolarPosition } from '@edgewarn/web-utils/geo';

/** Where the horizon sits, and how far above it the sun and moon climb, as fractions of the height. */
export const HORIZON_LINE = 0.78;
const SKY_SPAN = 0.7;
/** Below 1 the arch rises steeply at the edges and stays flat across the middle. */
const ARCH_FLATNESS = 0.38;
/** The sun counts as set once it is this far below the horizon; the moon takes over. */
const SUN_VISIBLE_DOWN_TO_DEG = -4;

export type Precipitation = 'none' | 'rain' | 'snow' | 'storm';

export interface SkyBody {
  kind: 'sun' | 'moon';
  altitudeDeg: number;
  /** How far along its path across the sky: 0 rising, 1 setting. */
  path: number;
}

export interface HorizonScene {
  category: WeatherCategory;
  /** Sky covered by cloud, 0 to 1. */
  cloudCover: number;
  precipitation: Precipitation;
  /** Rain or snow strength, 0 to 1. */
  intensity: number;
  fog: boolean;
  windMph: number;
  /** Meteorological: the direction the wind blows from. */
  windFromDeg: number;
  sunAltitudeDeg: number;
  body: SkyBody;
  /** Seeds every random choice so a given sky draws the same way each time. */
  seed: string;
}

const RAIN_INTENSITY: Partial<Record<WeatherCategory, number>> = {
  drizzle: 0.2, 'light-rain': 0.4, rain: 0.6, 'heavy-rain': 0.9, 'freezing-rain': 0.45, sleet: 0.5,
};
const DEFAULT_COVER: Record<WeatherCategory, number> = {
  'clear-day': 0.04, 'clear-night': 0.04, 'partly-cloudy-day': 0.45, 'partly-cloudy-night': 0.45,
  cloud: 0.95, 'cloud-night': 0.95, fog: 0.7, drizzle: 0.9, 'light-rain': 0.93, rain: 0.95, 'heavy-rain': 1,
  sleet: 0.95, 'freezing-rain': 0.95, snow: 0.9, thunder: 1,
};
/** With `aside`, the sun and moon use this share of each half of their path. */
const ASIDE = 0.4;
const CALM_WIND_MPH = 6;
const DEFAULT_WIND_FROM_DEG = 270;

export function buildScene(input: {
  category: WeatherCategory;
  windMph?: number | null;
  windFromDeg?: number | null;
  sun: SolarPosition;
  seed: string;
  /** Keep the sun and moon near the edges, because the clock is up where they would cross. */
  aside?: boolean;
}): HorizonScene {
  const { category, sun } = input;
  const place = (path: number) => (!input.aside ? path : path < 0.5 ? path * ASIDE : 1 - (1 - path) * ASIDE);
  const rain = RAIN_INTENSITY[category];
  const precipitation: Precipitation = category === 'thunder' ? 'storm' : category === 'snow' ? 'snow' : rain !== undefined ? 'rain' : 'none';
  const body: SkyBody = sun.altitudeDeg > SUN_VISIBLE_DOWN_TO_DEG
    ? { kind: 'sun', altitudeDeg: sun.altitudeDeg, path: place(pathFraction(sun, true)) }
    : { kind: 'moon', altitudeDeg: oppositeAltitude(sun), path: place(pathFraction(sun, false)) };
  return {
    category,
    cloudCover: DEFAULT_COVER[category],
    precipitation,
    intensity: category === 'thunder' ? 1 : category === 'snow' ? 0.6 : rain ?? 0,
    fog: category === 'fog',
    windMph: input.windMph ?? CALM_WIND_MPH,
    windFromDeg: input.windFromDeg ?? DEFAULT_WIND_FROM_DEG,
    sunAltitudeDeg: sun.altitudeDeg,
    body,
    seed: input.seed,
  };
}

/** Overcast, rain and snow are a gloomy sky wash, not drawn clouds. Thunderstorms and fog have their own treatment. */
export function isGloomy(scene: HorizonScene): boolean {
  if (scene.fog || scene.precipitation === 'storm') return false;
  return scene.precipitation !== 'none' || scene.category === 'cloud' || scene.category === 'cloud-night';
}

/**
 * Where the sun or moon sits in a canvas of this size: rising on the left, setting on the right, over a broad arch
 * that passes above the clock in the middle of the page. The website uses the true altitude instead, but its
 * middle is covered by cards.
 */
export function bodyPoint(body: SkyBody, width: number, height: number): { x: number; y: number } {
  const across = clamp(body.path, 0, 1);
  const climb = Math.max(0, Math.sin(across * Math.PI)) ** ARCH_FLATNESS;
  return { x: width * (0.05 + 0.9 * across), y: height * (HORIZON_LINE - climb * SKY_SPAN) };
}
