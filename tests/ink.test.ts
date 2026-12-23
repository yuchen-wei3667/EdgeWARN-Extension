import { solarPosition } from '@edgewarn/web-utils/geo';
import { expect, it } from 'vitest';
import { contrast } from '../shared/horizon/color';
import { landColor } from '../shared/horizon/ground';
import { INK, inkContrast, skyInk } from '../shared/horizon/ink';
import { buildScene } from '../shared/horizon/scene';
import { cardTheme, type WeatherCategory } from '../shared/horizon/theme';

const DAY: WeatherCategory[] = ['clear-day', 'partly-cloudy-day', 'cloud'];
const NIGHT: WeatherCategory[] = ['clear-night', 'partly-cloudy-night', 'cloud-night'];
const ANY: WeatherCategory[] = ['fog', 'drizzle', 'light-rain', 'rain', 'heavy-rain', 'sleet', 'freezing-rain', 'snow', 'thunder'];

/** Every sky the page can draw, through a midsummer and a midwinter day. */
const skies = ['2026-06-21', '2026-12-21'].flatMap((day) =>
  Array.from({ length: 96 }, (_, quarter) => new Date(Date.parse(`${day}T00:00:00Z`) + quarter * 900_000)).flatMap((time) => {
    const sun = solarPosition(40, -90, time);
    const categories = [...(sun.altitudeDeg > -0.8 ? DAY : NIGHT), ...ANY];
    return categories.map((category) => ({ scene: buildScene({ category, sun, seed: '' }), theme: cardTheme(category) }));
  }));

const label = ({ scene }: (typeof skies)[number]) => `${scene.category} at ${scene.sunAltitudeDeg.toFixed(1)}°`;

/** For a few minutes at dawn and dusk the sky passes through mid tones; the large text still has to clear 3:1. */
const isChanging = (altitude: number) => altitude < -2.5 && altitude > -6;

it('keeps the clock and weather readable on every sky', () => {
  const failing = skies.filter(({ scene, theme }) =>
    inkContrast(scene, theme, skyInk(scene, theme)) < (isChanging(scene.sunAltitudeDeg) ? 3 : 4.5));
  expect(failing.map(label)).toEqual([]);
});

it('keeps the white footer at 4.5:1 on every hill', () => {
  const failing = skies.filter(({ scene, theme }) => contrast(INK.light, landColor(scene, theme)) < 4.5);
  expect(failing.map(label)).toEqual([]);
});
