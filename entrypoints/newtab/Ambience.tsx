import { solarPosition } from '@edgewarn/web-utils/geo';
import { useMemo, type ReactNode } from 'react';
import type { Details } from '../../shared/details';
import { Horizon } from '../../shared/horizon/Horizon';
import { skyInk } from '../../shared/horizon/ink';
import { buildScene } from '../../shared/horizon/scene';
import { cardTheme } from '../../shared/horizon/theme';
import { dashboardUrl } from '../../shared/links';
import type { Settings } from '../../shared/settings';
import type { StormForecast } from '../../shared/storm/evaluate';
import { temperatureText } from '../../shared/units';
import { weatherCategory, type Weather } from '../../shared/weather';
import { arrangement } from '../../shared/widgets/arrangement';
import { rangeText, Widgets } from '../../shared/widgets/Widgets';

/** The sun moves slowly, so the picture is redrawn this often. */
const REDRAW_MS = 5 * 60 * 1000;
/** Where the sky is drawn for until a location is set: the middle of the lower 48. */
const NO_LOCATION = { lat: 39.8, lon: -98.6 };
/** The sun's upper edge touches the horizon at this altitude. */
const SUNRISE_DEG = -0.8;

/** The weather as a landscape, with the clock over it and the chosen widgets below. `children` go above everything. */
export function Ambience({ settings, weather, details, forecast, now, foot, onSetLocation, children }: {
  settings: Settings;
  weather: Weather | null;
  details: Details | null;
  forecast: StormForecast | null;
  now: number;
  foot: ReactNode;
  onSetLocation: () => void;
  children: ReactNode;
}) {
  const { location, units, server, stormNotice } = settings;
  const shown = arrangement(settings.pageLevel, settings.widgets)
    .filter((placed) => placed.shown && (placed.id !== 'storm' || stormNotice.enabled))
    .map(({ id }) => id);
  // The first two are the large type over the sky; the rest go on the glass below it.
  const board = weather ? shown.filter((id) => id !== 'now' && id !== 'range') : [];
  const range = weather && shown.includes('range') ? rangeText(weather, units) : '';

  return (
    <Page settings={settings} weather={weather} now={now}>
      {children}
      <main data-board={board.length > 0 || undefined}>
        <div className="now">
          <Clock now={now} />
          {location ? (
            <a className="weather" href={dashboardUrl(server, location)}>
              {weather && shown.includes('now') && (
                <p className="conditions">
                  {weather.temperatureF !== null && <span className="temperature">{temperatureText(weather.temperatureF, units)}</span>} {weather.conditions}
                </p>
              )}
              <p className="range">{weather ? (range ? `${range} in ${location.name}` : location.name) : `Getting the weather for ${location.name}`}</p>
            </a>
          ) : (
            <p className="range">
              <button type="button" className="text-button" onClick={onSetLocation}>Set your location</button> to see its weather here.
            </p>
          )}
        </div>
      </main>
      {weather && board.length > 0 && (
        <div className="board"><Widgets ids={board} data={{ weather, details, forecast, units, now }} /></div>
      )}
      {foot}
    </Page>
  );
}

/** The scene behind the page, and the text colour that reads on it. */
function Page({ settings, weather, now, children }: { settings: Settings; weather: Weather | null; now: number; children: ReactNode }) {
  const { lat, lon } = settings.location ?? NO_LOCATION;
  const drawnAt = Math.floor(now / REDRAW_MS) * REDRAW_MS;
  const { conditions = '', windMph, windFromDeg } = weather ?? {};
  const aside = settings.pageLevel === 'detailed';
  const scene = useMemo(() => {
    const sun = solarPosition(lat, lon, new Date(drawnAt));
    const category = weatherCategory(conditions, sun.altitudeDeg > SUNRISE_DEG);
    return buildScene({ category, windMph, windFromDeg, sun, aside, seed: `horizon-${lat.toFixed(2)}-${lon.toFixed(2)}-${category}` });
  }, [lat, lon, drawnAt, conditions, windMph, windFromDeg, aside]);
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
