import { mix, rgbString, type Rgb } from './color';
import { HORIZON_LINE, type HorizonScene } from './scene';
import { nightness, skyAt } from './sky';
import { seededRandom, type CardTheme } from './theme';
import { clamp } from '@edgewarn/web-utils/geo';

const SNOW_TONE: Rgb = [214, 224, 238];
const LAND_DAY: Rgb = [30, 78, 116];
const LAND_NIGHT: Rgb = [12, 22, 48];
const FOG_TONE = 'rgba(214,222,232,';
/** Rain is drawn light on a dark sky and blue on a light one, so it shows on both. */
const DROP_ON_DARK: Rgb = [186, 230, 253];
const DROP_ON_LIGHT: Rgb = [58, 116, 164];
/** Rain falls at about this speed, so a crosswind leans the drops by atan(wind / this). */
const TERMINAL_VELOCITY_MPH = 22;
const MAX_TILT_RAD = (38 * Math.PI) / 180;
const NEAREST_DEPTH = 0.92;
const RIDGES = [
  { base: 0.74, amplitude: 0.08, depth: 0.3, seed: 3.1, rough: 2.2 },
  { base: 0.81, amplitude: 0.06, depth: 0.62, seed: 7.7, rough: 3.8 },
  { base: 0.89, amplitude: 0.045, depth: NEAREST_DEPTH, seed: 11.3, rough: 5.4 },
];

function ridgeHeight(x: number, ridge: typeof RIDGES[number], index: number): number {
  return Math.sin(x * ridge.rough + ridge.seed) * 0.5
    + Math.sin(x * (5.1 + index * 2.3) + ridge.seed * 2) * 0.3
    + Math.sin(x * (11 + index * 3) + ridge.seed * 3) * 0.12;
}

/** The land's colour: the sky's at depth 0, full land at 1. The default is the nearest ridge, under the footer text. */
export function landColor(scene: HorizonScene, theme: CardTheme, depth = NEAREST_DEPTH): Rgb {
  return mix(skyAt(scene, theme, HORIZON_LINE), mix(LAND_DAY, LAND_NIGHT, nightness(scene)), depth);
}

/** Egg-shaped droplets, leaning with the wind and parked mid-fall. */
function drawRain(ctx: CanvasRenderingContext2D, width: number, height: number, scene: HorizonScene, random: () => number) {
  const from = (scene.windFromDeg * Math.PI) / 180;
  const sideways = -Math.sin(from) * scene.windMph;
  const down = Math.cos(from) * scene.windMph + TERMINAL_VELOCITY_MPH;
  const tilt = clamp(-Math.atan2(sideways, down), -MAX_TILT_RAD, MAX_TILT_RAD);
  const count = Math.round(40 + 160 * scene.intensity);
  const color = scene.precipitation === 'storm' || scene.body.kind === 'moon' ? DROP_ON_DARK : DROP_ON_LIGHT;
  for (let drop = 0; drop < count; drop += 1) {
    const x = random() * width;
    const y = height * (0.1 + random() * 0.7);
    const size = (1.4 + random() * 1.4) * (0.7 + scene.intensity * 0.5);
    const opacity = 0.3 + random() * 0.3;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(tilt);
    const body = ctx.createLinearGradient(0, -size * 2, 0, size * 2);
    body.addColorStop(0, rgbString(color, 0));
    body.addColorStop(1, rgbString(color, opacity));
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.5, size * 2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Snow parked mid-fall: soft white flecks. */
function drawSnow(ctx: CanvasRenderingContext2D, width: number, height: number, random: () => number) {
  for (let flake = 0; flake < 160; flake += 1) {
    ctx.fillStyle = rgbString([255, 255, 255], 0.5 + random() * 0.45);
    ctx.beginPath();
    ctx.arc(random() * width, random() * height * 0.85, 0.8 + random() * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Rain or snow, three ridgelines fading into the sky, snow on the tops, and valley fog. */
export function drawGroundLayer(ctx: CanvasRenderingContext2D, width: number, height: number, scene: HorizonScene, theme: CardTheme) {
  const random = seededRandom(`${scene.seed}-ground`);
  const horizon = skyAt(scene, theme, HORIZON_LINE);
  if (scene.precipitation === 'rain' || scene.precipitation === 'storm') drawRain(ctx, width, height, scene, random);
  if (scene.precipitation === 'snow') drawSnow(ctx, width, height, random);
  RIDGES.forEach((ridge, index) => {
    const body = landColor(scene, theme, ridge.depth);
    const top = scene.precipitation === 'snow' ? mix(body, SNOW_TONE, 0.75) : mix(body, horizon, 0.12);
    const base = height * ridge.base;
    const amplitude = height * ridge.amplitude;
    const fill = ctx.createLinearGradient(0, base - amplitude, 0, height);
    fill.addColorStop(0, rgbString(top));
    fill.addColorStop(0.5, rgbString(body));
    fill.addColorStop(1, rgbString(landColor(scene, theme, (1 + ridge.depth) / 2)));
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x < width + 6; x += 6) ctx.lineTo(x, base + ridgeHeight(x / width, ridge, index) * amplitude);
    ctx.lineTo(width, height);
    ctx.fill();
    if (scene.fog && index < RIDGES.length - 1) {
      const mist = ctx.createLinearGradient(0, base - amplitude, 0, base + amplitude * 2);
      mist.addColorStop(0, `${FOG_TONE}0)`);
      mist.addColorStop(1, `${FOG_TONE}0.4)`);
      ctx.fillStyle = mist;
      ctx.fillRect(0, base - amplitude, width, height - (base - amplitude));
    }
  });
}
