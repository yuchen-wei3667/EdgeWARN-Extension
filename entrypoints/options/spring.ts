/** Seconds the spring takes to get most of the way. */
const RESPONSE = 0.3;

/**
 * Moves a value to 0 from where it is, keeping the speed it had, with no overshoot. Returns a function that stops it.
 * With reduced motion it arrives at once.
 */
export function spring({ from, velocity }: { from: number; velocity: number }, onMove: (value: number) => void, onRest: () => void): () => void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    onRest();
    return () => {};
  }
  onMove(from);
  const rate = (2 * Math.PI) / RESPONSE;
  const start = performance.now();
  let frame = requestAnimationFrame(function step(now) {
    const seconds = Math.max(0, now - start) / 1000;
    const decay = Math.exp(-rate * seconds);
    const value = (from + (velocity + rate * from) * seconds) * decay;
    if (seconds > RESPONSE * 3 || (seconds > 0.05 && Math.abs(value) < 0.1)) return onRest();
    onMove(value);
    frame = requestAnimationFrame(step);
  });
  return () => {
    cancelAnimationFrame(frame);
    onRest();
  };
}

/** How far something moves when pulled `past` its limit: less and less. */
export function rubberband(past: number, size: number): number {
  return (past * size * 0.55) / (size + 0.55 * Math.abs(past));
}
