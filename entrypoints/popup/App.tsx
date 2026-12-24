import { browser } from '#imports';
import { activeAt } from '../../shared/alerts';
import { AlertBanner } from '../../shared/AlertBanner';
import { useExtras, useMinute, useRefresh, useSettings, useStored } from '../../shared/hooks';
import { dashboardUrl } from '../../shared/links';
import { alertCheckItem, alertStatus, forLocation, isWeatherOld, REFRESH_MESSAGE, timeText, weatherItem } from '../../shared/saved';
import { Segmented } from '../../shared/Segmented';
import { setSettings } from '../../shared/settings';
import { UNAVAILABLE } from '../../shared/storm/text';
import { StormNotice } from '../../shared/StormNotice';
import { arrangement, LEVELS } from '../../shared/widgets/arrangement';
import { Widgets } from '../../shared/widgets/Widgets';

const refresh = () => void browser.runtime.sendMessage(REFRESH_MESSAGE);
const openSettings = () => void browser.runtime.openOptionsPage();

export default function App() {
  const settings = useSettings();
  const savedCheck = useStored(alertCheckItem);
  const savedWeather = useStored(weatherItem);
  const now = useMinute();
  useRefresh(settings && settings.popupLevel === 'detailed');
  const { details, forecast } = useExtras(settings?.location ?? null, now);

  if (!settings || savedCheck === undefined || savedWeather === undefined) return null;

  const { location, enabled, server, popupLevel, stormNotice, units } = settings;
  const check = forLocation(savedCheck, location);
  const weather = forLocation(savedWeather, location);
  const status = alertStatus(location, savedCheck, now);
  const ids = arrangement(popupLevel, settings.widgets)
    .filter(({ id, shown }) => shown && (id !== 'storm' || stormNotice.enabled))
    .map(({ id }) => id);

  return (
    <main>
      <div className="scroll">
        <AlertBanner alerts={activeAt(check?.alerts ?? [], now)} settings={settings} now={now} newTab />
        {stormNotice.enabled && <StormNotice forecast={forecast} settings={settings} newTab />}
        <div className="body">
          <h1>{location?.name ?? 'EdgeWARN'}</h1>
          {location && (
            <Segmented label="How much to show" options={LEVELS} value={popupLevel} onChange={(level) => void setSettings({ popupLevel: level })} />
          )}
          {location && (weather
            ? <Widgets ids={ids} data={{ weather, details, forecast, units, now }} />
            : <p className="status">Getting the weather.</p>)}
          {weather && isWeatherOld(weather, now) && <p className="problem">Old weather, from {timeText(weather.fetchedAt)}</p>}
          <div className="checks">
            <p className={check && !status.ok ? 'status problem' : 'status'} role="status">{status.text}</p>
            {check && !status.ok && <button type="button" className="button" onClick={refresh}>Try again</button>}
            {location && stormNotice.enabled && (!forecast || forecast.level === null) && <p className="status">{UNAVAILABLE}.</p>}
          </div>
          {location && (
            <label className="notify">
              Alert notifications
              <input type="checkbox" className="switch" checked={enabled} onChange={() => void setSettings({ enabled: !enabled })} />
            </label>
          )}
        </div>
      </div>
      <div className="actions">
        {location
          ? <a className="button button-main" href={dashboardUrl(server, location)} target="_blank">Open EdgeWARN</a>
          : <button type="button" className="button button-main" onClick={openSettings}>Set location</button>}
        {location && <button type="button" className="button" onClick={openSettings}>Settings</button>}
      </div>
    </main>
  );
}
