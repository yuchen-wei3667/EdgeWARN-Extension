import { convertMilesPerHour, type WindSpeedUnit } from '@edgewarn/web-utils/met';

export type TemperatureUnit = 'F' | 'C';

export interface Units {
  temperature: TemperatureUnit;
  wind: WindSpeedUnit;
}

export const WIND_UNITS: { value: WindSpeedUnit; label: string }[] = [
  { value: 'mph', label: 'mph' },
  { value: 'kts', label: 'knots' },
  { value: 'km/h', label: 'km/h' },
];

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

/** The eight-point compass name of a direction in degrees. */
export const compassName = (degrees: number) => COMPASS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]!;

/** Rounded for display. `|| 0` turns −0 into 0. */
export const temperatureValue = (fahrenheit: number, { temperature }: Units) =>
  Math.round(temperature === 'C' ? ((fahrenheit - 32) * 5) / 9 : fahrenheit) || 0;

export const temperatureText = (fahrenheit: number, units: Units) => `${temperatureValue(fahrenheit, units)}°`;

export const speedText = (mph: number, { wind }: Units) =>
  `${Math.round(convertMilesPerHour(mph, wind))} ${wind === 'kts' ? 'kt' : wind}`;

/** Kilometres go with km/h; there is no separate setting. */
export function distanceText(miles: number, { wind }: Units): string {
  return wind === 'km/h' ? `${Math.max(1, Math.round(miles * 1.609344))} km` : `${Math.max(1, Math.round(miles))} mi`;
}

/** Inches of mercury go with Fahrenheit, hectopascals with Celsius. */
export const pressureText = (hpa: number, { temperature }: Units) =>
  temperature === 'C' ? `${Math.round(hpa)} hPa` : `${(hpa / 33.8639).toFixed(2)} inHg`;
