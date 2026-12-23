import { BellRing, Check, Play, Square, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SEVERITIES, type MinSeverity } from '../../shared/alerts';
import { useSettings } from '../../shared/hooks';
import { ALERT_TONES, setSettings, toneFile, type AlertTone, type Settings } from '../../shared/settings';
import { LocationSetting } from './LocationSetting';
import { Section, Tile } from './Section';
import { ServerSetting } from './ServerSetting';

const SEVERITY_LABELS: Record<MinSeverity, { short: string; note: string }> = {
  Minor: { short: 'All', note: 'Notifies you about every alert.' },
  Moderate: { short: 'Moderate', note: 'Notifies you about moderate, severe and extreme alerts.' },
  Severe: { short: 'Severe', note: 'Notifies you about severe and extreme alerts.' },
  Extreme: { short: 'Extreme', note: 'Notifies you about extreme alerts only.' },
};

export default function App() {
  const settings = useSettings();
  if (!settings) return null;
  return (
    <main>
      <header>
        <img src="/icon/128.png" alt="" width="56" height="56" />
        <h1>EdgeWARN settings</h1>
      </header>
      <LocationSetting settings={settings} />
      <NotificationSetting settings={settings} />
      <SoundSetting settings={settings} />
      <ServerSetting settings={settings} />
      <aside className="card limits">
        <Tile icon={TriangleAlert} color="#c93400" />
        <p>
          EdgeWARN checks for alerts once a minute, only while this browser is open and the computer is awake. Keep
          Wireless Emergency Alerts on your phone, or a weather radio, as your main source of warnings.
        </p>
      </aside>
    </main>
  );
}

function NotificationSetting({ settings: { enabled, minSeverity } }: { settings: Settings }) {
  return (
    <Section
      title="Notifications"
      note={`${enabled ? SEVERITY_LABELS[minSeverity].note : 'Notifications are off.'} New tabs show every active alert, whatever you pick here.`}
    >
      <label className="row">
        <Tile icon={BellRing} color="#d70015" />
        <span className="row-text">Notify me about NWS alerts</span>
        <input type="checkbox" className="switch" checked={enabled} onChange={() => void setSettings({ enabled: !enabled })} />
      </label>
      <fieldset className="row row-severity" disabled={!enabled}>
        <legend>Lowest severity</legend>
        <div className="segments" style={{ '--picked': SEVERITIES.indexOf(minSeverity) } as React.CSSProperties}>
          {SEVERITIES.map((severity) => (
            <label key={severity}>
              <input type="radio" name="severity" checked={minSeverity === severity} onChange={() => void setSettings({ minSeverity: severity })} />
              {SEVERITY_LABELS[severity].short}
            </label>
          ))}
        </div>
      </fieldset>
    </Section>
  );
}

function SoundSetting({ settings: { enabled, tone } }: { settings: Settings }) {
  const [player] = useState(() => new Audio());
  const [playing, setPlaying] = useState<AlertTone | null>(null);

  useEffect(() => {
    const stopped = () => setPlaying(null);
    player.addEventListener('ended', stopped);
    return () => {
      player.removeEventListener('ended', stopped);
      player.pause();
    };
  }, [player]);

  const toggle = (value: AlertTone) => {
    player.pause();
    if (playing === value) return setPlaying(null);
    player.src = toneFile(value, true);
    setPlaying(value);
    // Rejects when another tone replaces this one before it starts, which needs no handling.
    player.play().catch(() => {});
  };

  return (
    <Section title="Sound">
      {ALERT_TONES.map(({ value, label }) => (
        <div key={value} className="row row-tone">
          <label>
            <input type="radio" name="tone" disabled={!enabled} checked={tone === value} onChange={() => void setSettings({ tone: value })} />
            <Check className="check" size={20} strokeWidth={2.75} aria-hidden="true" />
            <span className="row-text">
              {label}
              {value === 'match' && (
                <small>Critical for tornado, severe thunderstorm and flash flood warnings. Standard for other alerts.</small>
              )}
            </span>
          </label>
          <button type="button" className="play" aria-label={`${playing === value ? 'Stop' : 'Play'} ${label}`} onClick={() => toggle(value)}>
            {playing === value ? <Square size={13} fill="currentColor" aria-hidden="true" /> : <Play size={15} fill="currentColor" aria-hidden="true" />}
          </button>
        </div>
      ))}
    </Section>
  );
}
