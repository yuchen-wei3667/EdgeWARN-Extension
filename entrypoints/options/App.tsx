import { useState } from 'react';
import { SEVERITIES, type MinSeverity } from '../../shared/alerts';
import { useSettings } from '../../shared/hooks';
import { ALERT_TONES, setSettings, toneFile, type AlertTone, type Settings } from '../../shared/settings';
import { LocationSetting } from './LocationSetting';
import { Section } from './Section';
import { ServerSetting } from './ServerSetting';
import { StormSetting } from './StormSetting';
import { ViewSetting, WidgetSetting } from './ViewSetting';

const SEVERITY_LABELS: Record<MinSeverity, string> = {
  Minor: 'All alerts',
  Moderate: 'Moderate and higher',
  Severe: 'Severe and higher',
  Extreme: 'Extreme only',
};

export default function App() {
  const settings = useSettings();
  if (!settings) return null;
  return (
    <main>
      <header>
        <img src="/icon/96.png" alt="" width="40" height="40" />
        <h1>EdgeWARN settings</h1>
      </header>
      <LocationSetting settings={settings} />
      <ViewSetting settings={settings} />
      <WidgetSetting settings={settings} />
      <NotificationSetting settings={settings} />
      <StormSetting settings={settings} />
      <ServerSetting settings={settings} />
      <p className="limits">
        EdgeWARN checks for alerts once a minute, only while this browser is open and the computer is awake. Keep
        Wireless Emergency Alerts on your phone, or a weather radio, as your main source of warnings.
      </p>
    </main>
  );
}

function NotificationSetting({ settings }: { settings: Settings }) {
  const [player] = useState(() => new Audio());
  const { enabled, minSeverity, tone } = settings;

  const play = () => {
    player.src = toneFile(tone, true);
    void player.play();
  };

  return (
    <Section title="Notifications">
      <label className="toggle">
        Notify me about NWS alerts
        <input type="checkbox" className="switch" checked={enabled} onChange={() => void setSettings({ enabled: !enabled })} />
      </label>
      <label className="field">
        Severity
        <select value={minSeverity} disabled={!enabled} onChange={({ target }) => void setSettings({ minSeverity: target.value as MinSeverity })}>
          {SEVERITIES.map((severity) => <option key={severity} value={severity}>{SEVERITY_LABELS[severity]}</option>)}
        </select>
      </label>
      <p className="help">New tabs show every active alert, whatever you pick here.</p>
      <div className="with-button">
        <label className="field">
          Sound
          <select value={tone} disabled={!enabled} onChange={({ target }) => void setSettings({ tone: target.value as AlertTone })}>
            {ALERT_TONES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <button type="button" className="button" onClick={play}>Play</button>
      </div>
      {tone === 'match' && (
        <p className="help">Tornado, severe thunderstorm and flash flood warnings use the critical tone. Other alerts use the standard one.</p>
      )}
    </Section>
  );
}
