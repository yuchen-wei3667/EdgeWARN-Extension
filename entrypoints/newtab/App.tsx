import { browser } from '#imports';
import { solarPosition } from '@edgewarn/web-utils/geo';
import { useEffect, useMemo } from 'react';
import { activeAt } from '../../shared/alerts';
import { AlertBanner } from '../../shared/AlertBanner';
import { useMinute, useSettings, useStored } from '../../shared/hooks';
import { Horizon } from '../../shared/horizon/Horizon';
import { skyInk } from '../../shared/horizon/ink';
import { buildScene } from '../../shared/horizon/scene';
import { cardTheme } from '../../shared/horizon/theme';
import { dashboardUrl } from '../../shared/links';
import {
  alertCheckItem,
  alertStatus,
  forLocation,
  isWeatherOld,
  REFRESH_MESSAGE,
  timeText,
  weatherItem,
} from '../../shared/saved';
import type { Settings } from '../../shared/settings';
import { weatherCategory, type Weather } from '../../shared/weather';

/** The sun moves slowly, so the picture is redrawn this often. */
const REDRAW_MS = 5 * 60 * 1000;
/** Where the sky is drawn for until a location is set: the middle of the lower 48. */
const NO_LOCATION = { lat: 39.8, lon: -98.6 };
/** The sun's upper edge touches the horizon at this altitude. */
const SUNRISE_DEG = -0.8;

const openSettings = () => void browser.runtime.openOptionsPage();

export default function App() {
  const settings = useSettings();
  const savedWeather = useStored(weatherItem);
  const savedCheck = useStored(alertCheckItem);
  const now = useMinute();

  useEffect(() => {
    void browser.runtime.sendMessage(REFRESH_MESSAGE);
  }, []);

  if (!settings || savedWeather === undefined || savedCheck === undefined) return null;

  const { location } = settings;
  const weather = forLocation(savedWeather, location);
  const check = forLocation(savedCheck, location);
  const status = alertStatus(location, savedCheck, now);

  return (
    <Page settings={settings} weather={weather} now={now}>
      <AlertBanner alerts={activeAt(check?.alerts ?? [], now)} settings={settings} now={now} />
      <main>
        <div className="now">
          <Clock now={now} />
          {location ? (
            <a className="weather" href={dashboardUrl(settings.server, location)}>
              {weather ? <Conditions weather={weather} place={location.name} /> : <p className="range">Getting the weather for {location.name}</p>}
            </a>
          ) : (
            <p className="range">
              <button type="button" className="text-button" onClick={openSettings}>Set your location</button> to see its weather here.
            </p>
          )}
        </div>
      </main>
      <footer className="foot">
        <a className="site" href={dashboardUrl(settings.server, location)}>
          <img src="/icon/48.png" alt="" width="24" height="24" />
          Open EdgeWARN
        </a>
        <div className="updated">
          {weather && (isWeatherOld(weather, now)
            ? <p className="notice">Old weather, from {savedTime(weather.fetchedAt, now)}</p>
            : <p>Updated {timeText(weather.fetchedAt)}</p>)}
          {check && !status.ok && <p className="notice">{status.text}</p>}
        </div>
        <button type="button" className="text-button" onClick={openSettings}>Settings</button>
      </footer>
    </Page>
  );
}

/** The scene behind the page, and the text colour that reads on it. */
function Page({ settings, weather, now, children }: { settings: Settings; weather: Weather | null; now: number; children: React.ReactNode }) {
  const { lat, lon } = settings.location ?? NO_LOCATION;
  const drawnAt = Math.floor(now / REDRAW_MS) * REDRAW_MS;
  const { conditions = '', windMph, windFromDeg } = weather ?? {};
  const scene = useMemo(() => {
    const sun = solarPosition(lat, lon, new Date(drawnAt));
    const category = weatherCategory(conditions, sun.altitudeDeg > SUNRISE_DEG);
    return buildScene({ category, windMph, windFromDeg, sun, seed: `horizon-${lat.toFixed(2)}-${lon.toFixed(2)}-${category}` });
  }, [lat, lon, drawnAt, conditions, windMph, windFromDeg]);
  return (
    <div className="page" data-ink={skyInk(scene, cardTheme(scene.category))}>
      <Horizon scene={scene} />
      {children}
    </div>
  );
}

function Clock({ now }: { now: number }) {
  const parts = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).formatToParts(now);
  const time = parts.filter(({ type }) => type !== 'dayPeriod').map(({ value }) => value).join('').trim();
  return <time className="clock">{time}</time>;
}

function Conditions({ weather, place }: { weather: Weather; place: string }) {
  const { temperatureF, conditions, highF, lowF } = weather;
  const range = [highF !== null && `High ${highF}°`, lowF !== null && `Low ${lowF}°`].filter(Boolean).join(', ');
  return (
    <>
      <p className="conditions">
        {temperatureF !== null && <span className="temperature">{temperatureF}°</span>} {conditions}
      </p>
      <p className="range">{range ? `${range} in ${place}` : place}</p>
    </>
  );
}

function savedTime(time: number, now: number): string {
  const sameDay = new Date(time).toDateString() === new Date(now).toDateString();
  return sameDay ? timeText(time) : `${new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeText(time)}`;
}
