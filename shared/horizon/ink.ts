import { contrast, type Rgb } from './color';
import type { HorizonScene } from './scene';
import { skyAt } from './sky';
import type { CardTheme } from './theme';

/** `dark` is navy text for light skies, `light` is white text for dark ones. */
export type Ink = 'dark' | 'light';

export const INK: Record<Ink, Rgb> = { dark: [10, 22, 40], light: [255, 255, 255] };

/** The part of the sky the clock and weather sit on, as fractions of the height. */
const TEXT_ZONE = [0.2, 0.3, 0.4, 0.5, 0.6];

/** The lowest contrast an ink has anywhere in the text zone. */
export function inkContrast(scene: HorizonScene, theme: CardTheme, ink: Ink): number {
  return Math.min(...TEXT_ZONE.map((height) => contrast(INK[ink], skyAt(scene, theme, height))));
}

export function skyInk(scene: HorizonScene, theme: CardTheme): Ink {
  return inkContrast(scene, theme, 'dark') >= inkContrast(scene, theme, 'light') ? 'dark' : 'light';
}
