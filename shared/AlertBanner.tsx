import { getEventColors } from '@edgewarn/web-utils/alerts';
import './alert-banner.css';
import { untilText, type ActiveAlert } from './alerts';
import { contrast, type Rgb } from './horizon/color';
import { alertUrl, dashboardUrl } from './links';
import type { Settings } from './settings';

/** Shown in full on the page; the rest are one click away. */
const MAX_ROWS = 3;

function parseHex(hex: string): Rgb {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

/** The event's official NWS colour, with black or white text, whichever reads better on it. */
function eventStyle(alert: ActiveAlert) {
  const background = getEventColors(alert.event, alert.severity).border;
  const fill = parseHex(background);
  return { background, color: contrast(fill, [0, 0, 0]) >= contrast(fill, [255, 255, 255]) ? '#000' : '#fff' };
}

/** Active alerts, most urgent first, on solid colour. `newTab` opens links beside a popup instead of inside it. */
export function AlertBanner({ alerts, settings, now, newTab = false }: {
  alerts: ActiveAlert[];
  settings: Settings;
  now: number;
  newTab?: boolean;
}) {
  if (alerts.length === 0) return null;
  const target = newTab ? '_blank' : undefined;
  const hidden = alerts.length - MAX_ROWS;
  return (
    <section className="alerts" aria-label="Active weather alerts">
      {alerts.slice(0, MAX_ROWS).map((alert, index) => (
        <a key={alert.id} className="alert" style={eventStyle(alert)} href={alertUrl(settings.server, alert.id, settings.location)} target={target}>
          <strong>{alert.title}</strong> <span className="alert-until">{untilText(alert, now)}</span>
          {index === 0 && (alert.action || alert.hazards) && (
            <span className="alert-detail">{[alert.action, alert.hazards].filter(Boolean).join(' ')}</span>
          )}
        </a>
      ))}
      {hidden > 0 && (
        <a className="alert alert-more" href={dashboardUrl(settings.server, settings.location)} target={target}>
          {hidden} more {hidden === 1 ? 'alert' : 'alerts'}
        </a>
      )}
    </section>
  );
}
