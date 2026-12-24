import {
  hazardLine,
  isConfirmedTornado,
  isCriticalAlertEvent,
  isFlashFloodEmergency,
  isPdsTornado,
  isTornadoEmergency,
  isTornadoWarning,
  normalizeOfficialAlertId,
  warningCopy,
  type NWSAlertFeature,
} from '@edgewarn/web-utils/alerts';

export const SEVERITIES = ['Minor', 'Moderate', 'Severe', 'Extreme'] as const;
export type MinSeverity = (typeof SEVERITIES)[number];

/** An NWS alert, cut down to what the extension shows and compares. */
export interface ActiveAlert {
  id: string;
  event: string;
  /** The event, or the emergency's own name ("Tornado emergency"). */
  title: string;
  severity: string;
  /** What to do, for the most dangerous warnings only. */
  action: string | null;
  /** Expected wind, hail or rotation, when the alert gives them. */
  hazards: string | null;
  critical: boolean;
  /** Rises when NWS upgrades the alert. */
  level: number;
  /** When the message lapses. After this the alert is never shown as active. */
  expires: string;
  /** When the weather is expected to end. */
  ends: string | null;
  /** Earlier alerts this one updates. */
  replaces: string[];
}

function threatTier(feature: NWSAlertFeature): number {
  if (isTornadoWarning(feature)) {
    if (isTornadoEmergency(feature)) return 2;
    return isPdsTornado(feature) || isConfirmedTornado(feature) ? 1 : 0;
  }
  return isFlashFloodWarning(feature) && isFlashFloodEmergency(feature) ? 2 : 0;
}

const isFlashFloodWarning = (feature: NWSAlertFeature) => /^flash flood warning$/i.test(feature.properties.event);

/** NWS marks some alerts "Unknown"; they rank with Minor, so "All alerts" includes them. */
const severityRank = (severity: string) => Math.max(0, SEVERITIES.indexOf(severity as MinSeverity));

export function toActiveAlert(feature: NWSAlertFeature): ActiveAlert {
  const properties = feature.properties as NWSAlertFeature['properties'] & { references?: { identifier?: string }[] };
  const copy = warningCopy(feature);
  const critical = isCriticalAlertEvent(properties.event);
  const tier = threatTier(feature);
  return {
    id: normalizeOfficialAlertId(properties.id || feature.id),
    event: properties.event,
    title: tier === 2 ? copy.title : properties.event,
    severity: properties.severity,
    action: critical ? copy.command : null,
    hazards: hazardLine(feature),
    critical,
    level: tier * 10 + severityRank(properties.severity),
    expires: properties.expires,
    ends: properties.ends ?? null,
    replaces: (properties.references ?? []).flatMap(({ identifier }) => identifier ?? []),
  };
}

/** Real, uncancelled alerts from an NWS response, in the order given. */
export function readAlerts(features: NWSAlertFeature[]): ActiveAlert[] {
  return features
    .filter(({ properties }) => properties.status === 'Actual' && properties.messageType !== 'Cancel')
    .map(toActiveAlert);
}

/** Alerts whose message has not lapsed. An unreadable time keeps the alert: showing it is the safer mistake. */
export function activeAt(alerts: ActiveAlert[], now: number): ActiveAlert[] {
  return alerts.filter(({ expires }) => !(Date.parse(expires) <= now));
}

/** What the user has already been told, by alert ID. Kept in storage so a browser restart does not repeat it. */
export type Notified = Record<string, { event: string; level: number; seenAt: number }>;

const FORGET_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Which alerts to notify about. An alert notifies once. NWS gives each update a new ID, so an update stays silent
 * unless it raised the level or changed the event.
 */
export function planNotifications(
  alerts: ActiveAlert[],
  notified: Notified,
  minSeverity: MinSeverity,
  now: number,
): { notify: ActiveAlert[]; notified: Notified } {
  const next: Notified = Object.fromEntries(
    Object.entries(notified).filter(([, entry]) => now - entry.seenAt < FORGET_AFTER_MS),
  );
  const notify: ActiveAlert[] = [];
  for (const alert of activeAt(alerts, now)) {
    if (severityRank(alert.severity) < severityRank(minSeverity)) continue;
    const told = [alert.id, ...alert.replaces]
      .flatMap((id) => notified[id] ?? [])
      .filter((entry) => entry.event === alert.event)
      .map((entry) => entry.level);
    const highest = Math.max(-Infinity, ...told);
    if (alert.level > highest) notify.push(alert);
    next[alert.id] = { event: alert.event, level: Math.max(alert.level, highest), seenAt: now };
  }
  return { notify, notified: next };
}

/** "until 4:15 PM", with the weekday when it is not today. */
export function untilText(alert: ActiveAlert, now: number): string {
  const end = new Date(alert.ends ?? alert.expires);
  if (Number.isNaN(end.getTime())) return '';
  const today = end.toDateString() === new Date(now).toDateString();
  return `until ${end.toLocaleString([], { weekday: today ? undefined : 'short', hour: 'numeric', minute: '2-digit' })}`;
}
