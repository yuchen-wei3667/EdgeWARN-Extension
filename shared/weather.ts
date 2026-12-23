import { createNWSClient, type NWSAPI, type NWSForecastPeriod } from '@edgewarn/web-utils/net';
import type { WeatherCategory } from './horizon/theme';

/** Browsers set their own User-Agent, so the client must not send one. */
export const nws = createNWSClient({ userAgent: null });

/** Current conditions and today's range at the saved location, as saved for the new tab page. */
export interface Weather {
  lat: number;
  lon: number;
  fetchedAt: number;
  /** Today at the location, so a high seen this morning is still known tonight. */
  day: string;
  temperatureF: number | null;
  conditions: string;
  windMph: number | null;
  windFromDeg: number | null;
  highF: number | null;
  lowF: number | null;
}

interface Observation {
  properties: {
    timestamp: string;
    textDescription?: string;
    temperature?: { value: number | null };
    windSpeed?: { value: number | null };
    windDirection?: { value: number | null };
  };
}

/** A station that has not reported for this long is passed over for the hourly forecast. */
const OBSERVATION_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

const dayAt = (time: number | string, timeZone: string) =>
  new Date(time).toLocaleDateString('en-CA', { timeZone });

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();

export function buildWeather(input: {
  location: { lat: number; lon: number };
  timeZone: string;
  daily: NWSForecastPeriod[];
  hourly: NWSForecastPeriod[];
  observation: Observation | null;
  previous: Weather | null;
  now: number;
}): Weather {
  const { location, timeZone, daily, hourly, previous, now } = input;
  const hour = hourly.find((period) => Date.parse(period.endTime) > now);
  const fresh = input.observation && now - Date.parse(input.observation.properties.timestamp) < OBSERVATION_MAX_AGE_MS;
  const observed = fresh ? input.observation?.properties : undefined;
  const celsius = observed?.temperature?.value;
  const kmh = observed?.windSpeed?.value;
  const forecastWind = hour?.windSpeed.match(/\d+/g)?.map(Number);
  const forecastDirection = COMPASS.indexOf(hour?.windDirection ?? '');

  const day = dayAt(now, timeZone);
  const today = daily.filter((period) => dayAt(period.startTime, timeZone) === day);
  // By evening the forecast starts at "Tonight", so the day's high comes from the last saved copy.
  const earlier = previous?.day === day && previous.lat === location.lat && previous.lon === location.lon ? previous : null;

  return {
    lat: location.lat,
    lon: location.lon,
    fetchedAt: now,
    day,
    temperatureF: celsius != null ? Math.round((celsius * 9) / 5 + 32) : (hour?.temperature ?? null),
    conditions: sentenceCase(observed?.textDescription || hour?.shortForecast || ''),
    windMph: kmh != null ? kmh * 0.621371 : forecastWind ? Math.max(...forecastWind) : null,
    windFromDeg: observed?.windDirection?.value ?? (forecastDirection < 0 ? null : forecastDirection * 22.5),
    highF: today.find((period) => period.isDaytime)?.temperature ?? earlier?.highF ?? null,
    lowF: today.find((period) => !period.isDaytime)?.temperature ?? earlier?.lowF ?? null,
  };
}

export async function fetchWeather(
  location: { lat: number; lon: number },
  previous: Weather | null,
  client: NWSAPI = nws,
): Promise<Weather> {
  const point = await client.getPoint(location.lat, location.lon);
  const { forecast, forecastHourly, observationStations, timeZone } =
    point.properties as typeof point.properties & { observationStations: string };
  const [daily, hourly, observation] = await Promise.all([
    client.getForecast(forecast),
    client.getHourlyForecast(forecastHourly),
    latestObservation(client, observationStations).catch(() => null),
  ]);
  return buildWeather({
    location,
    timeZone,
    daily: daily.properties.periods,
    hourly: hourly.properties.periods,
    observation,
    previous,
    now: Date.now(),
  });
}

async function latestObservation(client: NWSAPI, stationsUrl: string): Promise<Observation | null> {
  const stations = await client.getStations<{ features: { properties: { stationIdentifier: string } }[] }>(stationsUrl);
  const nearest = stations.features[0]?.properties.stationIdentifier;
  return nearest ? client.getLatestObservation<Observation>(nearest) : null;
}

/** The website's mapping from NWS wording to a sky. */
export function weatherCategory(conditions: string, isDay: boolean): WeatherCategory {
  const text = conditions.toLowerCase();
  const has = (...words: string[]) => words.some((word) => text.includes(word));
  if (has('freezing rain', 'freezing drizzle', 'ice storm')) return 'freezing-rain';
  if (has('sleet', 'ice pellets', 'wintry mix')) return 'sleet';
  if (has('thunder', 'storm')) return 'thunder';
  if (has('rain') && has('snow')) return 'sleet';
  if (has('snow')) return 'snow';
  if (has('heavy rain', 'downpour', 'torrential')) return 'heavy-rain';
  if (has('drizzle')) return 'drizzle';
  if (has('light rain')) return 'light-rain';
  if (has('rain', 'shower')) return 'rain';
  if (has('fog', 'haze', 'mist')) return 'fog';
  if (has('partly cloudy', 'partly sunny')) return isDay ? 'partly-cloudy-day' : 'partly-cloudy-night';
  if (has('cloud', 'overcast')) return isDay ? 'cloud' : 'cloud-night';
  return isDay ? 'clear-day' : 'clear-night';
}
