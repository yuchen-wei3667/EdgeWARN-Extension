import { parseCardTint, type Rgba } from './color';

/** The website's weather categories. */
export type WeatherCategory =
  | 'clear-day' | 'clear-night' | 'partly-cloudy-day' | 'partly-cloudy-night' | 'cloud' | 'cloud-night' | 'fog'
  | 'drizzle' | 'light-rain' | 'rain' | 'heavy-rain' | 'sleet' | 'freezing-rain' | 'snow' | 'thunder';

/** One weather theme as numbers: the base tint, the glow and the cloud colour. */
export interface CardTheme {
  base: Rgba;
  glow: Rgba;
  cloud: Rgba;
}

export const STAR_SIZE_SCALE = 1.75;

/** The same seed always gives the same numbers, so a given sky draws the same way each time. */
export function seededRandom(seed: string) {
  let state = 2166136261;
  for (const character of seed) {
    state ^= character.charCodeAt(0);
    state = Math.imul(state, 16777619);
  }

  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967295;
  };
}

/** The website's card tints (base, glow, cloud), unchanged. The lighter look comes from sky.ts and ground.ts. */
const TINTS: Record<WeatherCategory, [base: string, glow: string, cloud: string]> = {
  'clear-day': ['rgb(54 118 158 / 0.55)', 'rgb(234 186 103 / 0.18)', 'transparent'],
  'clear-night': ['rgb(16 26 66 / 0.70)', 'transparent', 'transparent'],
  'partly-cloudy-day': ['rgb(62 111 145 / 0.50)', 'rgb(222 181 113 / 0.18)', 'rgb(181 194 205 / 0.30)'],
  'partly-cloudy-night': ['rgb(24 39 73 / 0.65)', 'rgb(149 133 189 / 0.38)', 'rgb(113 139 169 / 0.30)'],
  cloud: ['rgb(81 102 122 / 0.48)', 'rgb(172 184 195 / 0.27)', 'rgb(176 190 201 / 0.33)'],
  'cloud-night': ['rgb(39 49 72 / 0.65)', 'rgb(143 132 174 / 0.31)', 'rgb(111 132 153 / 0.28)'],
  fog: ['rgb(77 99 114 / 0.43)', 'transparent', 'rgb(166 181 191 / 0.32)'],
  rain: ['rgb(35 58 80 / 0.65)', 'rgb(78 158 191 / 0.46)', 'rgb(124 143 158 / 0.28)'],
  drizzle: ['rgb(52 76 96 / 0.55)', 'rgb(125 211 252 / 0.35)', 'rgb(148 163 178 / 0.28)'],
  'light-rain': ['rgb(45 68 91 / 0.60)', 'rgb(56 189 248 / 0.38)', 'rgb(148 163 178 / 0.29)'],
  'heavy-rain': ['rgb(23 42 64 / 0.72)', 'rgb(14 165 233 / 0.50)', 'rgb(100 125 145 / 0.30)'],
  sleet: ['rgb(43 68 91 / 0.62)', 'rgb(56 189 248 / 0.34)', 'rgb(148 163 178 / 0.30)'],
  'freezing-rain': ['rgb(38 65 88 / 0.65)', 'rgb(56 189 248 / 0.40)', 'rgb(165 180 196 / 0.31)'],
  snow: ['rgb(78 118 144 / 0.48)', 'rgb(187 217 231 / 0.39)', 'rgb(182 202 217 / 0.34)'],
  thunder: ['rgb(29 36 54 / 0.72)', 'rgb(104 139 187 / 0.40)', 'rgb(106 123 145 / 0.29)'],
};

export function cardTheme(category: WeatherCategory): CardTheme {
  const [base, glow, cloud] = TINTS[category];
  return { base: parseCardTint(base), glow: parseCardTint(glow), cloud: parseCardTint(cloud) };
}
