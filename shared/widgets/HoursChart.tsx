import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { temperatureText, type Units } from '../units';
import type { Hour } from '../weather';

const LINE_HEIGHT = 84;
/** Room above and below the line for the high and low labels. */
const LINE_PAD = 20;
const RAIN_TOP = LINE_HEIGHT + 22;
const RAIN_HEIGHT = 34;
const AXIS_HEIGHT = 20;
const HEIGHT = RAIN_TOP + RAIN_HEIGHT + AXIS_HEIGHT;

const hourText = (time: number) => new Date(time).toLocaleTimeString([], { hour: 'numeric' });
const dayText = (time: number) => new Date(time).toLocaleDateString([], { weekday: 'short' });

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)));
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

/** Temperature and rain chance on two scales, one above the other, sharing the hours. */
export function HoursChart({ hours, units }: { hours: Hour[]; units: Units }) {
  const { ref, width } = useWidth();
  const [picked, setPicked] = useState<number | null>(null);

  const temperatures = hours.map(({ temperatureF }) => temperatureF);
  const low = Math.min(...temperatures);
  const high = Math.max(...temperatures);
  const step = width / hours.length;
  const x = (index: number) => (index + 0.5) * step;
  const y = (value: number) => LINE_PAD + ((high - value) / (high - low || 1)) * (LINE_HEIGHT - 2 * LINE_PAD);
  const extremes = [
    { index: temperatures.indexOf(high), value: high, dy: -8 },
    ...(high > low ? [{ index: temperatures.indexOf(low), value: low, dy: 17 }] : []),
  ];

  const pick = ({ clientX, currentTarget }: PointerEvent<SVGSVGElement>) => {
    const index = Math.floor((clientX - currentTarget.getBoundingClientRect().left) / step);
    setPicked(Math.min(hours.length - 1, Math.max(0, index)));
  };
  const nudge = (event: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    setPicked((index) => Math.min(hours.length - 1, Math.max(0, (index ?? -1) + by)));
  };

  const shown = picked === null ? null : hours[picked];
  return (
    <div ref={ref} className="chart">
      <p className="chart-reading" aria-live="polite">
        {shown
          ? <>{dayText(shown.time)} {hourText(shown.time)}: <strong>{temperatureText(shown.temperatureF, units)}</strong>, {shown.rainChance}% rain</>
          : 'Temperature'}
      </p>
      {width > 0 && (
        <svg
          width={width}
          height={HEIGHT}
          role="img"
          aria-label={`Temperature and rain chance for the next ${hours.length} hours. Use the arrow keys to read each hour.`}
          tabIndex={0}
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={() => setPicked(null)}
          onBlur={() => setPicked(null)}
          onKeyDown={nudge}
        >
          {hours.map(({ time }, index) => new Date(time).getHours() % 12 === 0 && index > 0 && (
            <g key={time}>
              <line className="chart-grid" x1={index * step} x2={index * step} y1={0} y2={RAIN_TOP + RAIN_HEIGHT} />
              {width - index * step > 40 && (
                <text className="chart-tick" x={index * step + 4} y={HEIGHT - 5}>{new Date(time).getHours() === 0 ? dayText(time) : hourText(time)}</text>
              )}
            </g>
          ))}
          <text className="chart-tick" x={0} y={RAIN_TOP - 7}>Rain chance</text>
          <line className="chart-base" x1={0} x2={width} y1={RAIN_TOP + RAIN_HEIGHT} y2={RAIN_TOP + RAIN_HEIGHT} />
          {hours.map(({ time, rainChance }, index) => rainChance > 0 && (
            <path key={time} className="chart-rain" d={column(index * step + 1, Math.max(1, step - 2), (rainChance / 100) * RAIN_HEIGHT)} />
          ))}
          <polyline className="chart-line" points={hours.map(({ temperatureF }, index) => `${x(index)},${y(temperatureF)}`).join(' ')} />
          {extremes.map(({ index, value, dy }) => (
            <text key={dy} className="chart-label" x={Math.min(width - 14, Math.max(14, x(index)))} y={y(value) + dy} textAnchor="middle">{temperatureText(value, units)}</text>
          ))}
          {picked !== null && shown && (
            <>
              <line className="chart-cursor" x1={x(picked)} x2={x(picked)} y1={0} y2={RAIN_TOP + RAIN_HEIGHT} />
              <circle className="chart-dot" cx={x(picked)} cy={y(shown.temperatureF)} r={4.5} />
            </>
          )}
        </svg>
      )}
    </div>
  );
}

/** A column standing on the rain baseline, rounded at the top only. */
function column(left: number, width: number, height: number): string {
  const base = RAIN_TOP + RAIN_HEIGHT;
  const radius = Math.min(2, width / 2, height);
  return `M${left} ${base}v${-(height - radius)}q0 ${-radius} ${radius} ${-radius}h${width - 2 * radius}q${radius} 0 ${radius} ${radius}v${height - radius}z`;
}
