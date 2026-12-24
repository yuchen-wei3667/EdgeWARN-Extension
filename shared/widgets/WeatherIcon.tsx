import type { ReactNode } from 'react';
import type { WeatherCategory } from '../horizon/theme';
import { weatherCategory } from '../weather';

const CLOUD = 'M7 17.5a3.75 3.75 0 0 1-.4-7.48 5.5 5.5 0 0 1 10.6-.9A4.25 4.25 0 0 1 17 17.5Z';
const HIGH_CLOUD = 'M7 14.5a3.75 3.75 0 0 1-.4-7.48 5.5 5.5 0 0 1 10.6-.9A4.25 4.25 0 0 1 17 14.5Z';

const moon = <path d="M19 14.2A7.6 7.6 0 0 1 9.8 5a7.6 7.6 0 1 0 9.2 9.2Z" />;
const sun = (
  <>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
  </>
);
const cloudWith = (more: ReactNode) => <><path d={HIGH_CLOUD} />{more}</>;
const rain = cloudWith(<path d="m8.5 17.5-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" />);
const snow = cloudWith(<path d="M8 18v.01M12 18v.01M16 18v.01M10 21v.01M14 21v.01" strokeWidth="2" />);
const mixed = cloudWith(<path d="m8.5 17.5-1 3M12 19v.01M16.5 17.5l-1 3" />);

const ICONS: Record<WeatherCategory, ReactNode> = {
  'clear-day': sun,
  'clear-night': moon,
  'partly-cloudy-day': (
    <>
      <path d="M9 3v1.5M3.5 8.5H5M4.8 4.3l1.1 1.1M13.2 4.3l-1.1 1.1M5.6 10.5a3.6 3.6 0 1 1 6.6-2.7" />
      <path d="M9.5 19.5a3.2 3.2 0 0 1-.3-6.4 4.8 4.8 0 0 1 9.2-.7 3.6 3.6 0 0 1-.2 7.1Z" />
    </>
  ),
  'partly-cloudy-night': (
    <>
      <path d="M12.7 7.6A5 5 0 0 1 8.4 3a5 5 0 0 0-2.5 8.4" />
      <path d="M9.5 19.5a3.2 3.2 0 0 1-.3-6.4 4.8 4.8 0 0 1 9.2-.7 3.6 3.6 0 0 1-.2 7.1Z" />
    </>
  ),
  cloud: <path d={CLOUD} />,
  'cloud-night': <path d={CLOUD} />,
  fog: cloudWith(<path d="M5 18h14M8 21h8" />),
  drizzle: rain,
  'light-rain': rain,
  rain,
  'heavy-rain': rain,
  sleet: mixed,
  'freezing-rain': mixed,
  snow,
  thunder: cloudWith(<path d="m12.5 15-2.5 3.5h3.5L11.5 22" />),
};

/** A line drawing of the weather. The words are always beside it or in the row's label, so it is hidden from screen readers. */
export function WeatherIcon({ conditions, isDay }: { conditions: string; isDay: boolean }) {
  return (
    <svg className="weather-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[weatherCategory(conditions, isDay)]}
    </svg>
  );
}
