import { useEffect, useRef } from 'react';
import { drawCloudLayer } from './clouds';
import { drawGroundLayer } from './ground';
import './horizon.css';
import { startLightning } from './lightning';
import type { HorizonScene } from './scene';
import { drawSkyLayer } from './sky';
import { cardTheme } from './theme';

const MAX_DEVICE_PIXEL_RATIO = 1.5;

/** Match the canvas to its box and return a context that draws in CSS pixels. */
function fit(canvas: HTMLCanvasElement) {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DEVICE_PIXEL_RATIO);
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width, height, dpr };
}

/** Runs `draw` now and after every resize. */
function onResize(element: HTMLElement, draw: () => void) {
  draw();
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  });
  observer.observe(element);
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
  };
}

/** The dashboard's landscape: sky, drifting clouds and land, with lightning in a storm. */
export function Horizon({ scene }: { scene: HorizonScene }) {
  const root = useRef<HTMLDivElement>(null);
  const sky = useRef<HTMLCanvasElement>(null);
  const clouds = useRef<HTMLCanvasElement>(null);
  const ground = useRef<HTMLCanvasElement>(null);

  useEffect(() => onResize(root.current!, () => {
    const theme = cardTheme(scene.category);
    const skyBox = fit(sky.current!);
    const cloudBox = fit(clouds.current!);
    const groundBox = fit(ground.current!);
    if (skyBox.width === 0 || skyBox.height === 0) return;
    drawSkyLayer(skyBox.ctx, skyBox.width, skyBox.height, scene, theme);
    drawCloudLayer(cloudBox.ctx, cloudBox.width, skyBox.width, cloudBox.height, cloudBox.dpr, scene, theme);
    drawGroundLayer(groundBox.ctx, groundBox.width, groundBox.height, scene, theme);
  }), [scene]);

  return (
    <div ref={root} className="horizon" aria-hidden="true">
      <canvas ref={sky} />
      <canvas ref={clouds} className="horizon-clouds" />
      {scene.precipitation === 'storm' && <Lightning />}
      <canvas ref={ground} />
    </div>
  );
}

function Lightning() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current!;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let box = { width: 0, height: 0 };
    const stopResizing = onResize(element, () => { box = fit(element); });
    let stop = () => {};
    const follow = () => {
      stop();
      stop = reduced.matches ? () => {} : startLightning(element, () => box);
    };
    follow();
    reduced.addEventListener('change', follow);
    return () => {
      reduced.removeEventListener('change', follow);
      stop();
      stopResizing();
    };
  }, []);

  return <canvas ref={canvas} />;
}
