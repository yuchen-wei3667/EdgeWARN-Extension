import { mix, rgbString, smoothstep, type Rgb, type Rgba } from './color';
import { bodyPoint, HORIZON_LINE, isGloomy, type HorizonScene } from './scene';
import { seededRandom, STAR_SIZE_SCALE, type CardTheme } from './theme';
import { clamp } from '@edgewarn/web-utils/geo';

/** The website lays its tints over one navy. Here the ground colour follows the light, which is what makes this sky lighter. */
const DAY_BASE: Rgb = [150, 196, 232];
const NIGHT_BASE: Rgb = [22, 36, 74];
const STORM_BASE: Rgb = [62, 80, 112];
/** A storm's horizon stays dark enough for white text. */
const STORM_LIFT = 0.35;
const SUNRISE_GLOW: Rgb = [255, 196, 150];
const TWILIGHT_MAUVE: Rgb = [170, 160, 205];
const MOON_LIGHT: Rgb = [225, 237, 255];
const SUN_DISC_RGB: Rgb = [255, 250, 236];
/** Warm light over a blue sky mixes to khaki, so only a tight halo is warm and the wide glow is white. */
const SUNLIGHT: Rgb = [244, 250, 255];
const SUN_HALO: Rgb = [255, 240, 205];
/** How much of its own opacity a card tint keeps over the base. */
const BASE_STRENGTH = 0.45;
const DAY_ZENITH: Rgb = [104, 178, 238];
const DAY_HORIZON: Rgb = [206, 234, 252];
const NIGHT_ZENITH: Rgb = [16, 28, 68];
const NIGHT_HORIZON: Rgb = [62, 88, 150];
/** The sun has opened the sky fully by this altitude. */
const DAYLIGHT_FULL_AT_DEG = 30;
/**
 * The sky stays light until the sun is this far below the horizon, then darkens quickly. A slow fade would spend
 * most of dusk at mid tones that neither navy nor white text reads well on.
 */
const NIGHT_STARTS_AT_DEG = -2;
const NIGHT_FULL_AT_DEG = -7;
const DAYLIGHT_STRENGTH = 0.7;
const DAYLIGHT_CLOUD_LOSS = 0.75;
const NIGHT_STRENGTH = 0.92;
const WARM_STRENGTH = 0.85;
/** The sky warms while the sun is within this many degrees of the horizon. */
const WARM_BAND_DEG = 18;
const STAR_FIELDS: Partial<Record<string, { count: number; opacity: number }>> = {
  'clear-night': { count: 260, opacity: 0.78 },
  'partly-cloudy-night': { count: 160, opacity: 0.3 },
};
const GLOOM_DAY_TOP: Rgb = [146, 170, 198];
const GLOOM_DAY_LOW: Rgb = [206, 220, 234];
const GLOOM_NIGHT_TOP: Rgb = [28, 38, 60];
const GLOOM_NIGHT_LOW: Rgb = [58, 72, 100];
const SMEAR_RADIUS = 0.34;
const SMEAR_OPACITY = 0.26;
const GLOOM_OPACITY = 0.82;
const GLOOM_LOW_SHARE = 0.8;
const STAR_CARD_OPACITY = 0.78;
const STARS_FULL_AT_DEG = -10;
const STARS_START_AT_DEG = -1;
const STAR_SKY_FRACTION = 0.82;
const FALLBACK_ACCENT: Rgba = [96, 132, 196, 0.3];
/** The gradient reaches the horizon colour just below the horizon line. */
const HORIZON_STOP = HORIZON_LINE + 0.08;

interface SkyColors {
  top: Rgb;
  horizon: Rgb;
  /** 0 to 1: how much sunrise or sunset colour is in the sky. */
  warmth: number;
}

/** 0 by day, 1 once the night has fully deepened. */
export const nightness = (scene: HorizonScene) => smoothstep(NIGHT_STARTS_AT_DEG, NIGHT_FULL_AT_DEG, scene.sunAltitudeDeg);

export function skyColors(scene: HorizonScene, theme: CardTheme): SkyColors {
  const night = nightness(scene);
  const storm = scene.precipitation === 'storm';
  const base = mix(storm ? STORM_BASE : DAY_BASE, NIGHT_BASE, night);
  const top = mix(base, theme.base, clamp(theme.base[3] * BASE_STRENGTH, 0, 1));
  const accent = theme.glow[3] > 0 ? theme.glow : theme.cloud[3] > 0 ? theme.cloud : FALLBACK_ACCENT;
  const lifted = mix(top, accent, storm ? STORM_LIFT : clamp(accent[3] * 1.5 + 0.2, 0, 1));
  // Daylight opens the sky toward a clear blue, less so under cloud; night deepens toward indigo.
  const daylight = smoothstep(0, DAYLIGHT_FULL_AT_DEG, scene.sunAltitudeDeg) * (1 - scene.cloudCover * DAYLIGHT_CLOUD_LOSS);
  const warmth = clamp(1 - Math.abs(scene.sunAltitudeDeg) / WARM_BAND_DEG, 0, 1) * (1 - scene.cloudCover * 0.7);
  let skyTop = mix(mix(top, DAY_ZENITH, daylight * DAYLIGHT_STRENGTH), NIGHT_ZENITH, night * NIGHT_STRENGTH);
  let horizon = mix(mix(lifted, DAY_HORIZON, daylight * DAYLIGHT_STRENGTH), NIGHT_HORIZON, night * NIGHT_STRENGTH);
  skyTop = mix(skyTop, TWILIGHT_MAUVE, warmth * 0.35 * (1 - night));
  horizon = mix(horizon, SUNRISE_GLOW, warmth * WARM_STRENGTH * (1 - night));
  return { top: skyTop, horizon, warmth };
}

/** Skies washed flat grey. */
const isGrey = (scene: HorizonScene) => scene.fog || isGloomy(scene);

function gloomColors(scene: HorizonScene): [overhead: Rgb, low: Rgb] {
  return scene.body.kind === 'moon' ? [GLOOM_NIGHT_TOP, GLOOM_NIGHT_LOW] : [GLOOM_DAY_TOP, GLOOM_DAY_LOW];
}

/** The sky's colour at a height, 0 at the top and 1 at the bottom, without glows, stars or drawn clouds. */
export function skyAt(scene: HorizonScene, theme: CardTheme, height: number): Rgb {
  const colors = skyColors(scene, theme);
  const down = clamp(height / HORIZON_STOP, 0, 1);
  const color = mix(colors.top, colors.horizon, down);
  if (!isGrey(scene)) return color;
  const [overhead, low] = gloomColors(scene);
  return mix(color, mix(overhead, low, down), GLOOM_OPACITY * (1 - down * (1 - GLOOM_LOW_SHARE)));
}

function glow(ctx: CanvasRenderingContext2D, width: number, height: number, x: number, y: number, radius: number, color: Rgb | Rgba, alpha: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgbString(color, alpha));
  gradient.addColorStop(1, rgbString(color, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);
}

/** A partly cloudy night hides stars along a diagonal band; this is that mask. */
function starMask(category: string, x: number, y: number, width: number, height: number): number {
  if (category !== 'partly-cloudy-night') return 1;
  const angle = (125 * Math.PI) / 180;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  const t = ((x - width / 2) * dx + (y - height / 2) * dy) / length + 0.5;
  return t < 0.1 ? 1 : t < 0.42 ? 1 - (t - 0.1) / 0.32 : t < 0.72 ? (t - 0.42) / 0.3 : 1;
}

function drawStars(ctx: CanvasRenderingContext2D, width: number, height: number, scene: HorizonScene) {
  const field = STAR_FIELDS[scene.category];
  if (!field) return;
  const ramp = clamp((scene.sunAltitudeDeg - STARS_START_AT_DEG) / (STARS_FULL_AT_DEG - STARS_START_AT_DEG), 0, 1);
  if (ramp <= 0) return;
  const random = seededRandom(`${scene.seed}-stars`);
  const skyHeight = height * STAR_SKY_FRACTION;
  for (let index = 0; index < field.count; index += 1) {
    const x = ((3 + random() * 94) / 100) * width;
    const y = ((5 + random() * 90) / 100) * skyHeight;
    const bright = index % 6 === 0;
    const medium = !bright && index % 3 === 0;
    const radius = ((bright ? 0.95 : medium ? 0.65 : 0.3) + random() * 0.35) * STAR_SIZE_SCALE * 0.8;
    const base = (bright ? 0.82 : medium ? 0.55 : 0.28) + random() * 0.16;
    const nearHorizon = 1 - smoothstep(0.35, 0.8, y / skyHeight) * 0.8;
    const opacity = base * (field.opacity / STAR_CARD_OPACITY) * ramp * starMask(scene.category, x, y, width, height) * nearHorizon;
    const color: Rgb = index % 4 === 0 ? [255, 242, 220] : [225, 237, 255];
    if (bright) {
      const halo = ctx.createRadialGradient(x, y, 0, x, y, radius * 3.5);
      halo.addColorStop(0, rgbString(color, 0.16 * ramp));
      halo.addColorStop(1, rgbString(color, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(x - radius * 4, y - radius * 4, radius * 8, radius * 8);
    }
    ctx.fillStyle = rgbString(color, opacity);
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Overcast, fog, rain and snow: the whole sky goes flat grey, darker overhead and paler toward the horizon. */
function drawGloom(ctx: CanvasRenderingContext2D, width: number, height: number, scene: HorizonScene) {
  if (!isGrey(scene)) return;
  const [overhead, low] = gloomColors(scene);
  const wash = ctx.createLinearGradient(0, 0, 0, height * HORIZON_STOP);
  wash.addColorStop(0, rgbString(overhead, GLOOM_OPACITY));
  wash.addColorStop(1, rgbString(low, GLOOM_OPACITY * GLOOM_LOW_SHARE));
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, width, height);
}

/** Gradient sky, the weather's glow, stars and the sun or moon. Clouds, rain and land are separate layers. */
export function drawSkyLayer(ctx: CanvasRenderingContext2D, width: number, height: number, scene: HorizonScene, theme: CardTheme) {
  const colors = skyColors(scene, theme);
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, rgbString(colors.top));
  gradient.addColorStop(HORIZON_STOP, rgbString(colors.horizon));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  const point = bodyPoint(scene.body, width, height);
  const wet = scene.precipitation === 'rain';
  const storm = scene.precipitation === 'storm';
  // Rain glows low in the sky and storms glow high; otherwise the glow sits on the sun or moon.
  const glowAt = wet ? { x: width * 0.5, y: height * 0.82 } : storm ? { x: width * 0.62, y: height * 0.28 } : point;
  if (scene.category === 'clear-day' || scene.category === 'partly-cloudy-day') {
    glow(ctx, width, height, point.x, point.y, height * 0.8, SUNLIGHT, 0.5);
    glow(ctx, width, height, point.x, point.y, height * 0.16, SUN_HALO, 0.75);
  } else if (theme.glow[3] > 0) {
    glow(ctx, width, height, glowAt.x, glowAt.y, height * 0.9, theme.glow, theme.glow[3]);
  }

  drawStars(ctx, width, height, scene);
  drawGloom(ctx, width, height, scene);

  const hidden = scene.fog || (scene.precipitation !== 'none' && scene.category !== 'drizzle');
  if (scene.body.altitudeDeg <= -2 || hidden) return;
  if (isGloomy(scene)) {
    // Cloudy and drizzle: the sun or moon is only a pale smear of light behind the overcast, with no edge.
    glow(ctx, width, height, point.x, point.y, height * SMEAR_RADIUS, scene.body.kind === 'sun' ? SUNLIGHT : MOON_LIGHT, SMEAR_OPACITY);
    return;
  }
  const clearness = 1 - clamp(scene.cloudCover * 0.75, 0, 1);
  if (scene.body.kind === 'moon') {
    glow(ctx, width, height, point.x, point.y, height * 0.6, MOON_LIGHT, 0.1 * clearness);
    glow(ctx, width, height, point.x, point.y, height * 0.2, MOON_LIGHT, 0.2 * clearness);
  }
  ctx.fillStyle = rgbString(scene.body.kind === 'sun' ? SUN_DISC_RGB : MOON_LIGHT, 0.92);
  ctx.globalAlpha = 0.25 + 0.75 * clearness;
  ctx.beginPath();
  ctx.arc(point.x, point.y, height * (scene.body.kind === 'sun' ? 0.034 : 0.028), 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
