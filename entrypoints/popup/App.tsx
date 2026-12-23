import { browser } from '#imports';
import { useEffect } from 'react';
import { activeAt } from '../../shared/alerts';
import { AlertBanner } from '../../shared/AlertBanner';
import { useMinute, useSettings, useStored } from '../../shared/hooks';
import { dashboardUrl } from '../../shared/links';
import { alertCheckItem, alertStatus, forLocation, REFRESH_MESSAGE } from '../../shared/saved';
import { setSettings } from '../../shared/settings';

const refresh = () => void browser.runtime.sendMessage(REFRESH_MESSAGE);

export default function App() {
  const settings = useSettings();
  const savedCheck = useStored(alertCheckItem);
  const now = useMinute();

  useEffect(refresh, []);

  if (!settings || savedCheck === undefined) return null;

  const { location, enabled, server } = settings;
  const check = forLocation(savedCheck, location);
  const status = alertStatus(location, savedCheck, now);

  return (
    <main>
      <AlertBanner alerts={activeAt(check?.alerts ?? [], now)} settings={settings} now={now} newTab />
      <div className="body">
        <h1>{location?.name ?? 'EdgeWARN'}</h1>
        <p className={check && !status.ok ? 'status problem' : 'status'} role="status">{status.text}</p>
        {check && !status.ok && <button type="button" className="button" onClick={refresh}>Try again</button>}
        {location && (
          <label className="notify">
            Alert notifications
            <input type="checkbox" className="switch" checked={enabled} onChange={() => void setSettings({ enabled: !enabled })} />
          </label>
        )}
      </div>
      <div className="actions">
        {location
          ? <a className="button button-main" href={dashboardUrl(server, location)} target="_blank">Open EdgeWARN</a>
          : <button type="button" className="button button-main" onClick={() => void browser.runtime.openOptionsPage()}>Set location</button>}
        {location && <button type="button" className="button" onClick={() => void browser.runtime.openOptionsPage()}>Settings</button>}
      </div>
    </main>
  );
}
