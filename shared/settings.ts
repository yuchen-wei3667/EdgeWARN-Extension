import { storage } from '#imports';
import type { MinSeverity } from './alerts';
import { PUBLIC_SERVER } from './links';
import type { RadarField } from './mrms/fields';
import type { NoticeLevel } from './storm/levels';
import type { Units } from './units';
import type { Arrangements, Level } from './widgets/arrangement';

/** Name of the periodic background alarm that checks for new weather alerts. */
export const CHECK_ALARM = 'weather-check';

/** How often (minutes) the background worker polls for severe weather alerts. */
export const CHECK_INTERVAL_MINUTES = 1;

const TONE_FILES = {
  standard: '/assets/standard-alert.mp3',
  critical: '/assets/critical-alert.mp3',
  eas: '/assets/eas-alert.wav',
} as const;

export const ALERT_TONES = [
  { value: 'match', label: 'Match the alert' },
  { value: 'standard', label: 'Standard' },
  { value: 'critical', label: 'Critical' },
  { value: 'eas', label: 'Emergency Alert System' },
] as const;

export type AlertTone = (typeof ALERT_TONES)[number]['value'];

export type ToneFile = (typeof TONE_FILES)[keyof typeof TONE_FILES];

/** The sound to play. `match` uses the critical tone for critical events and the standard tone otherwise. */
export function toneFile(tone: AlertTone, critical: boolean): ToneFile {
  return TONE_FILES[tone === 'match' ? (critical ? 'critical' : 'standard') : tone];
}

export interface SavedLocation {
  lat: number;
  lon: number;
  name: string;
}

export interface Settings {
  /** Show notifications for new alerts. The new tab page shows alerts either way. */
  enabled: boolean;
  /** Which alert tone to play for new notifications. */
  tone: AlertTone;
  /** The lowest NWS severity that notifies. */
  minSeverity: MinSeverity;
  /** Origin of the EdgeWARN site that links and notifications open. */
  server: string;
  location: SavedLocation | null;
  /** What a new tab opens in. */
  view: View;
  /** How much weather the Ambience view and the popup show. Each remembers its own. */
  pageLevel: Level;
  popupLevel: Level;
  /** The user's widget order for each level they changed. */
  widgets: Arrangements;
  units: Units;
  radarField: RadarField;
  /** EdgeWARN's own storm forecast. Off until the user turns it on: it is experimental and uses 10 to 20 MB an hour near storms. */
  stormNotice: { enabled: boolean; minLevel: NoticeLevel };
}

export type View = 'ambience' | 'radar';

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  tone: 'match',
  minSeverity: 'Severe',
  server: PUBLIC_SERVER,
  location: null,
  view: 'ambience',
  pageLevel: 'simple',
  popupLevel: 'simple',
  widgets: {},
  units: { temperature: 'F', wind: 'mph' },
  radarField: 'reflectivity',
  stormNotice: { enabled: false, minLevel: 2 },
};

export const settingsItem = storage.defineItem<Partial<Settings>>('local:settings', {
  fallback: DEFAULT_SETTINGS,
});

/** Fill in what an older version did not save, and drop tone names it used that no longer exist. */
export function readSettings(stored: Partial<Settings>): Settings {
  const settings = { ...DEFAULT_SETTINGS, ...stored };
  const known = ALERT_TONES.some(({ value }) => value === settings.tone);
  return known ? settings : { ...settings, tone: DEFAULT_SETTINGS.tone };
}

export async function getSettings(): Promise<Settings> {
  return readSettings(await settingsItem.getValue());
}

/** Merge a partial settings patch on top of the currently stored settings. */
export async function setSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = { ...(await getSettings()), ...patch };
  await settingsItem.setValue(next);
  return next;
}
