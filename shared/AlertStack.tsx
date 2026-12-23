import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import './alert-stack.css';
import { untilText, type ActiveAlert } from './alerts';
import { eventIcon, eventStyle } from './eventLook';
import { alertUrl } from './links';
import type { Settings } from './settings';

/** Shown before the rest are folded away. Critical warnings are never folded. */
const MAX_CARDS = 3;

interface Props {
  alerts: ActiveAlert[];
  settings: Settings;
  now: number;
  /** Opens links beside a popup instead of inside it. */
  newTab?: boolean;
}

/** Active alerts as cards, most urgent first. Critical warnings are filled with their colour; the rest are tinted glass. */
export function AlertStack({ alerts, ...rest }: Props) {
  const [open, setOpen] = useState(false);
  if (alerts.length === 0) return null;
  const critical = alerts.filter((alert) => alert.critical);
  const others = alerts.filter((alert) => !alert.critical);
  const room = Math.max(0, MAX_CARDS - critical.length);
  // A button that hides a single card takes as much space as the card.
  const shown = others.length - room > 1 ? room : others.length;
  const folded = others.slice(shown);
  return (
    <section className="alerts" aria-label="Active weather alerts">
      {[...critical, ...others.slice(0, shown)].map((alert) => <AlertCard key={alert.id} alert={alert} {...rest} />)}
      {folded.length > 0 && (
        <>
          <div className="alerts-folded" data-open={open} inert={!open}>
            <div>{folded.map((alert) => <AlertCard key={alert.id} alert={alert} {...rest} />)}</div>
          </div>
          <button type="button" className="alerts-more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Show less' : `${folded.length} more alerts`}
            <ChevronDown size={16} strokeWidth={2.5} aria-hidden="true" />
          </button>
        </>
      )}
    </section>
  );
}

function AlertCard({ alert, settings, now, newTab }: Omit<Props, 'alerts'> & { alert: ActiveAlert }) {
  const Icon = eventIcon(alert.event);
  return (
    <a
      className="alert"
      data-critical={alert.critical || undefined}
      style={eventStyle(alert)}
      href={alertUrl(settings.server, alert.id, settings.location)}
      target={newTab ? '_blank' : undefined}
    >
      <span className="alert-icon"><Icon size="1.5em" strokeWidth={2.1} aria-hidden="true" /></span>
      <span className="alert-text">
        <strong>{alert.title}</strong>
        {alert.action && <span className="alert-action">{alert.action}</span>}
        {alert.hazards && <span className="alert-detail">{alert.hazards}</span>}
        <span className="alert-until">{untilText(alert, now)}</span>
      </span>
      <ChevronRight className="alert-go" size={18} strokeWidth={2.5} aria-hidden="true" />
    </a>
  );
}
