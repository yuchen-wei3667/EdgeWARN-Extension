import type { CSSProperties, ReactNode } from 'react';
import { LIGHTNING_MILES, type Details } from '../details';
import type { StormForecast } from '../storm/evaluate';
import { approachingText, EXPERIMENTAL, UNAVAILABLE } from '../storm/text';
import { compassName, distanceText, pressureText, speedText, temperatureText, type Units } from '../units';
import type { Day, Hour, Weather } from '../weather';
import type { WidgetId } from './arrangement';
import { HoursChart } from './HoursChart';
import { WeatherIcon } from './WeatherIcon';
import './widgets.css';

const NEXT_HOURS = 12;
const MISSING = 'No data';

export interface WidgetData {
  weather: Weather;
  /** Null while it loads, or when it is too old to show. */
  details: Details | null;
  /** Null when there is no current answer. */
  forecast: StormForecast | null;
  units: Units;
  now: number;
}

/** The level's widgets in the user's order. Small ones share rows; wide ones get their own. */
export function Widgets({ ids, data }: { ids: WidgetId[]; data: WidgetData }) {
  return <div className="widgets">{ids.map((id) => <Widget key={id} id={id} {...data} />)}</div>;
}

function Widget({ id, weather, details, forecast, units, now }: WidgetData & { id: WidgetId }) {
  const hours = weather.hours.filter(({ time }) => time > now - 3_600_000);
  switch (id) {
    case 'now':
      return (
        <section className="widget wide current">
          <p className="current-temperature">{weather.temperatureF === null ? '–' : temperatureText(weather.temperatureF, units)}</p>
          <p className="current-conditions">{weather.conditions}</p>
          <WeatherIcon conditions={weather.conditions} isDay={hours[0]?.isDay ?? true} />
        </section>
      );
    case 'range':
      return <section className="widget wide"><p>{rangeText(weather, units) || 'No high or low yet'}</p></section>;
    case 'feels':
      return <Stat label="Feels like" value={weather.feelsLikeF !== null && temperatureText(weather.feelsLikeF, units)} />;
    case 'wind':
      return (
        <Stat
          label="Wind"
          value={weather.windMph !== null && (weather.windMph < 1 ? 'Calm' : speedText(weather.windMph, units))}
          note={weather.windFromDeg !== null && (weather.windMph ?? 0) >= 1 && `From the ${compassName(weather.windFromDeg)}`}
        />
      );
    case 'rain':
      return <Stat label="Rain chance" value={hours.length > 0 && `${Math.max(...hours.slice(0, NEXT_HOURS).map(({ rainChance }) => rainChance))}%`} note="Next 12 hours" />;
    case 'dewpoint':
      return <Stat label="Dew point" value={weather.dewpointF !== null && temperatureText(weather.dewpointF, units)} />;
    case 'humidity':
      return <Stat label="Humidity" value={weather.humidity !== null && `${Math.round(weather.humidity)}%`} />;
    case 'pressure':
      return <Stat label="Pressure" value={weather.pressureHpa !== null && pressureText(weather.pressureHpa, units)} />;
    case 'gusts':
      return <Stat label="Gusts" value={weather.gustMph === null ? 'None reported' : speedText(weather.gustMph, units)} />;
    case 'lightning': {
      const lightning = details?.lightning;
      const within = `within ${distanceText(LIGHTNING_MILES, units)}`;
      return (
        <Stat
          label="Lightning"
          value={lightning && (lightning.miles === null ? 'None' : distanceText(lightning.miles, units))}
          note={lightning && (lightning.miles === null ? `${within[0]!.toUpperCase()}${within.slice(1)}` : 'Last 15 minutes')}
        />
      );
    }
    case 'outlook':
      return <Stat label="Severe outlook" value={details?.outlook?.risk} note={details?.outlook && 'Today'} />;
    case 'storm':
      return <NearestStorm forecast={forecast} units={units} />;
    case 'hours':
      return <Hours hours={hours.slice(0, NEXT_HOURS)} units={units} />;
    case 'chart':
      return <Wide label={`Next ${hours.length || 48} hours`}>{hours.length > 1 ? <HoursChart hours={hours} units={units} /> : <p>{MISSING}</p>}</Wide>;
    case 'week':
      return <Wide label="7-day forecast"><Week days={weather.days} units={units} /></Wide>;
  }
}

export function rangeText({ highF, lowF }: Weather, units: Units): string {
  return [highF !== null && `High ${temperatureText(highF, units)}`, lowF !== null && `Low ${temperatureText(lowF, units)}`].filter(Boolean).join(', ');
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <section className="widget">
      <h3>{label}</h3>
      <p className={value ? 'value' : 'value missing'}>{value || MISSING}</p>
      {value && note && <p className="note">{note}</p>}
    </section>
  );
}

function Wide({ label, children }: { label: string; children: ReactNode }) {
  return <section className="widget wide"><h3>{label}</h3>{children}</section>;
}

function NearestStorm({ forecast, units }: { forecast: StormForecast | null; units: Units }) {
  const known = forecast !== null && forecast.level !== null;
  const storm = known && forecast.nearest ? approachingText(forecast.nearest, units) : null;
  return (
    <Wide label="Nearest approaching storm">
      <p className="value">{storm?.title ?? (known ? 'None moving toward you' : UNAVAILABLE)}</p>
      <p className="note">{storm && `${storm.detail} `}{EXPERIMENTAL}.</p>
    </Wide>
  );
}

function Hours({ hours, units }: { hours: Hour[]; units: Units }) {
  if (hours.length === 0) return <Wide label="Next 12 hours"><p>{MISSING}</p></Wide>;
  return (
    <Wide label="Next 12 hours">
      <ol className="hours" tabIndex={0} aria-label="Next 12 hours">
        {hours.map(({ time, temperatureF, rainChance, conditions, isDay }, index) => (
          <li key={time} title={conditions}>
            <span className="note">{index === 0 ? 'Now' : new Date(time).toLocaleTimeString([], { hour: 'numeric' })}</span>
            <WeatherIcon conditions={conditions} isDay={isDay} />
            <span className="hidden">{conditions}, </span>
            <strong>{temperatureText(temperatureF, units)}</strong>
            <span className="note">{rainChance > 0 ? <>{rainChance}%<span className="hidden"> rain</span></> : '\u00a0'}</span>
          </li>
        ))}
      </ol>
    </Wide>
  );
}

function Week({ days, units }: { days: Day[]; units: Units }) {
  const temperatures = days.flatMap(({ highF, lowF }) => [highF, lowF]).filter((value) => value !== null);
  if (temperatures.length === 0) return <p>{MISSING}</p>;
  const low = Math.min(...temperatures);
  const span = Math.max(...temperatures) - low || 1;
  return (
    <ol className="week">
      {days.map(({ date, highF, lowF, rainChance, conditions }, index) => {
        const from = lowF ?? highF ?? low;
        const to = highF ?? lowF ?? low;
        const bar = { '--from': (from - low) / span, '--to': (to - low) / span } as CSSProperties;
        return (
          <li key={date} title={conditions}>
            {/* Noon, so no time zone can move it to another day. */}
            <span>{index === 0 ? 'Today' : new Date(`${date}T12:00`).toLocaleDateString([], { weekday: 'short' })}</span>
            <WeatherIcon conditions={conditions} isDay />
            <span className="hidden">{conditions}</span>
            <span className="note">{rainChance > 0 && <>{rainChance}%<span className="hidden"> rain</span></>}</span>
            <span className="week-low"><span className="hidden">Low </span>{lowF === null ? '–' : temperatureText(lowF, units)}</span>
            <span className="week-bar" style={bar} />
            <strong><span className="hidden">High </span>{highF === null ? '–' : temperatureText(highF, units)}</strong>
          </li>
        );
      })}
    </ol>
  );
}
