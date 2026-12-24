import { createNWSClient, type NWSAPI, type NWSForecastPeriod } from '@edgewarn/web-utils/net';
import { steadmanApparentTemperature } from '@edgewarn/web-utils/met';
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
  feelsLikeF: number | null;
  dewpointF: number | null;
  humidity: number | null;
  pressureHpa: number | null;
  /** Null when the station reports no gusts, or has not reported. */
  gustMph: number | null;
  /** The next 48 hours, starting with this one. */
  hours: Hour[];
  /** The next 7 days, starting with today. */
  days: Day[];
}

export interface Hour {
  /** When the hour starts, epoch ms. */
  time: number;
  temperatureF: number;
  rainChance: number;
  conditions: string;
  isDay: boolean;
}

export interface Day {
  /** `YYYY-MM-DD` at the location. */
  date: string;
  highF: number | null;
  lowF: number | null;
  rainChance: number;
  conditions: string;
}

export const WEATHER_REFRESH_MS = 15 * 60 * 1000;

/**
 * Weather saved by the first version, which had no hours, days or other widget data. The time is moved back so the
 * worker fetches it all at its next check. (Returning null would not do it: WXT then keeps the old value.)
 */
export function addWidgetData(old: Partial<Weather> & { fetchedAt: number } | null): Weather | null {
  const missing = { feelsLikeF: null, dewpointF: null, humidity: null, pressureHpa: null, gustMph: null, hours: [], days: [] };
  return old && ({ ...missing, ...old, fetchedAt: old.fetchedAt - WEATHER_REFRESH_MS } as Weather);
}

/** What NWS sends with each forecast period but the package does not type. */
type Period = NWSForecastPeriod & {
  probabilityOfPrecipitation?: { value: number | null };
  dewpoint?: { value: number | null };
  relativeHumidity?: { value: number | null };
};

interface Observation {
  properties: {
    timestamp: string;
    textDescription?: string;
    temperature?: { value: number | null };
    windSpeed?: { value: number | null };
    windDirection?: { value: number | null };
    windGust?: { value: number | null };
    dewpoint?: { value: number | null };
    relativeHumidity?: { value: number | null };
    seaLevelPressure?: { value: number | null };
    barometricPressure?: { value: number | null };
  };
}

/** A station that has not reported for this long is passed over for the hourly forecast. */
const OBSERVATION_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

const dayAt = (time: number | string, timeZone: string) =>
  new Date(time).toLocaleDateString('en-CA', { timeZone });

const fahrenheit = (celsius: number) => (celsius * 9) / 5 + 32;
const milesPerHour = (kmh: number) => kmh * 0.621371;
const rainChance = (period: Period) => period.probabilityOfPrecipitation?.value ?? 0;

const HOURS = 48;
const DAYS = 7;

const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1).toLowerCase();

export function buildWeather(input: {
  location: { lat: number; lon: number };
  timeZone: string;
  daily: Period[];
  hourly: Period[];
  observation: Observation | null;
  previous: Weather | null;
  now: number;
}): Weather {
  const { location, timeZone, daily, hourly, previous, now } = input;
  const ahead = hourly.filter((period) => Date.parse(period.endTime) > now).slice(0, HOURS);
  const hour = ahead[0];
  const fresh = input.observation && now - Date.parse(input.observation.properties.timestamp) < OBSERVATION_MAX_AGE_MS;
  const observed = fresh ? input.observation?.properties : undefined;
  const celsius = observed?.temperature?.value;
  const kmh = observed?.windSpeed?.value;
  const gustKmh = observed?.windGust?.value;
  const dewpoint = observed?.dewpoint?.value ?? hour?.dewpoint?.value;
  const humidity = observed?.relativeHumidity?.value ?? hour?.relativeHumidity?.value ?? null;
  const pascals = observed?.seaLevelPressure?.value ?? observed?.barometricPressure?.value;
  const forecastWind = hour?.windSpeed.match(/\d+/g)?.map(Number);
  const forecastDirection = COMPASS.indexOf(hour?.windDirection ?? '');

  const day = dayAt(now, timeZone);
  const today = daily.filter((period) => dayAt(period.startTime, timeZone) === day);
  // By evening the forecast starts at "Tonight", so the day's high comes from the last saved copy.
  const earlier = previous?.day === day && previous.lat === location.lat && previous.lon === location.lon ? previous : null;

  const temperatureF = celsius != null ? fahrenheit(celsius) : (hour?.temperature ?? null);
  const windMph = kmh != null ? milesPerHour(kmh) : forecastWind ? Math.max(...forecastWind) : null;
  const highF = today.find((period) => period.isDaytime)?.temperature ?? earlier?.highF ?? null;
  const lowF = today.find((period) => !period.isDaytime)?.temperature ?? earlier?.lowF ?? null;

  return {
    lat: location.lat,
    lon: location.lon,
    fetchedAt: now,
    day,
    temperatureF,
    conditions: sentenceCase(observed?.textDescription || hour?.shortForecast || ''),
    windMph,
    windFromDeg: observed?.windDirection?.value ?? (forecastDirection < 0 ? null : forecastDirection * 22.5),
    highF,
    lowF,
    feelsLikeF: temperatureF === null || humidity === null || windMph === null
      ? null
      : steadmanApparentTemperature(temperatureF, humidity, windMph),
    dewpointF: dewpoint != null ? fahrenheit(dewpoint) : null,
    humidity,
    pressureHpa: pascals != null ? pascals / 100 : null,
    gustMph: gustKmh != null ? milesPerHour(gustKmh) : null,
    hours: ahead.map((period) => ({
      time: Date.parse(period.startTime),
      temperatureF: period.temperature,
      rainChance: rainChance(period),
      conditions: sentenceCase(period.shortForecast),
      isDay: period.isDaytime,
    })),
    days: buildDays(daily, timeZone, { date: day, highF, lowF }),
  };
}

/** One row a day. Today's high and low are the ones shown everywhere else. */
function buildDays(daily: Period[], timeZone: string, today: { date: string; highF: number | null; lowF: number | null }): Day[] {
  const byDate = new Map<string, Period[]>();
  for (const period of daily) {
    const date = dayAt(period.startTime, timeZone);
    if (date >= today.date) byDate.set(date, [...(byDate.get(date) ?? []), period]);
  }
  return [...byDate].slice(0, DAYS).map(([date, periods]) => {
    const light = periods.find((period) => period.isDaytime);
    const night = periods.findLast((period) => !period.isDaytime);
    return {
      date,
      highF: light?.temperature ?? null,
      lowF: night?.temperature ?? null,
      rainChance: Math.max(...periods.map(rainChance)),
      conditions: sentenceCase((light ?? night)?.shortForecast ?? ''),
      ...(date === today.date && today),
    };
  });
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
