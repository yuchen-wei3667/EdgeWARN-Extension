import { browser, defineBackground } from '#imports';
import { loadLocationAlerts } from '@edgewarn/web-utils/alerts/nws';
import { planNotifications, readAlerts, untilText, type ActiveAlert } from '../shared/alerts';
import { alertUrl } from '../shared/links';
import {
  alertCheckItem,
  alertStatus,
  forLocation,
  notifiedItem,
  REFRESH_MESSAGE,
  WEATHER_REFRESH_MS,
  weatherItem,
} from '../shared/saved';
import {
  CHECK_ALARM,
  CHECK_INTERVAL_MINUTES,
  getSettings,
  settingsItem,
  toneFile,
  type SavedLocation,
  type ToneFile,
} from '../shared/settings';
import { fetchWeather, nws } from '../shared/weather';

/** A page that opens this soon after a check does not cause another one. */
const RECHECK_AFTER_MS = 30_000;

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(({ reason }) => {
    startChecking();
    if (reason === 'install') void browser.runtime.openOptionsPage();
  });
  browser.runtime.onStartup.addListener(startChecking);

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === CHECK_ALARM) void refresh();
  });
  browser.runtime.onMessage.addListener((message) => {
    if (message === REFRESH_MESSAGE) void refresh();
  });
  settingsItem.watch(() => void refresh());

  browser.notifications.onClicked.addListener((alertId) => void openAlert(alertId));
});

function startChecking() {
  void browser.alarms.create(CHECK_ALARM, { periodInMinutes: CHECK_INTERVAL_MINUTES });
  void refresh();
}

let queue = Promise.resolve();

/** Runs one refresh at a time, so two triggers at once cannot notify twice. */
function refresh(): Promise<void> {
  queue = queue.then(runRefresh).catch((error) => console.error('[EdgeWARN] refresh failed', error));
  return queue;
}

async function runRefresh(): Promise<void> {
  const { location } = await getSettings();
  if (location) await Promise.all([refreshAlerts(location), refreshWeather(location)]);
  await showStatus();
}

async function refreshWeather(location: SavedLocation): Promise<void> {
  const saved = await weatherItem.getValue();
  const current = forLocation(saved, location);
  if (current && Date.now() - current.fetchedAt < WEATHER_REFRESH_MS) return;
  try {
    await weatherItem.setValue(await fetchWeather(location, saved));
  } catch (error) {
    // The saved copy stays, and pages mark it as old by its time.
    console.warn('[EdgeWARN] weather request failed', error);
  }
}

async function refreshAlerts(location: SavedLocation): Promise<void> {
  const { lat, lon } = location;
  const previous = forLocation(await alertCheckItem.getValue(), location);
  if (previous?.checkedAt && !previous.failed && Date.now() - previous.checkedAt < RECHECK_AFTER_MS) return;
  let alerts: ActiveAlert[];
  try {
    alerts = readAlerts(await loadLocationAlerts({ lat, lon }, { source: 'nws', nws }));
  } catch (error) {
    console.warn('[EdgeWARN] alert request failed', error);
    await alertCheckItem.setValue({ lat, lon, checkedAt: null, alerts: [], ...previous, failed: true });
    return;
  }
  await alertCheckItem.setValue({ lat, lon, checkedAt: Date.now(), failed: false, alerts });
  await notifyNew(alerts);
}

async function notifyNew(alerts: ActiveAlert[]): Promise<void> {
  const { enabled, minSeverity, tone } = await getSettings();
  if (!enabled) return;
  const now = Date.now();
  const plan = planNotifications(alerts, await notifiedItem.getValue(), minSeverity, now);
  for (const alert of plan.notify) {
    await browser.notifications.create(alert.id, {
      type: 'basic',
      iconUrl: browser.runtime.getURL('/icon/128.png'),
      title: `${alert.title} ${untilText(alert, now)}`.trim(),
      message: [alert.action, alert.hazards].filter(Boolean).join(' ') || 'Open EdgeWARN for the details.',
      priority: 2,
      requireInteraction: alert.critical,
    });
  }
  // Saved after showing: if the worker stops in between, a repeat is better than a missed alert.
  await notifiedItem.setValue(plan.notified);
  if (plan.notify.length > 0) await playTone(toneFile(tone, plan.notify.some(({ critical }) => critical)));
}

/** A service worker has no audio, so an offscreen page plays it. Chrome closes that page after 30 s of silence. */
async function playTone(file: ToneFile): Promise<void> {
  if (!(await browser.offscreen.hasDocument())) {
    await browser.offscreen.createDocument({
      url: '/offscreen.html',
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Play the alert tone for a new weather alert.',
    });
  }
  await browser.runtime.sendMessage({ playTone: file });
}

async function openAlert(alertId: string): Promise<void> {
  const { server, location } = await getSettings();
  const url = alertUrl(server, alertId, location);
  // With no window open there is nowhere to put a tab.
  await browser.tabs.create({ url }).catch(() => browser.windows.create({ url }));
  await browser.notifications.clear(alertId);
}

async function showStatus(): Promise<void> {
  const { location } = await getSettings();
  const status = alertStatus(location, await alertCheckItem.getValue(), Date.now());
  await browser.action.setBadgeBackgroundColor({ color: '#fbbf24' });
  await browser.action.setBadgeTextColor({ color: '#0a1628' });
  await browser.action.setBadgeText({ text: status.ok ? '' : '!' });
  await browser.action.setTitle({ title: status.ok ? 'EdgeWARN' : `EdgeWARN: ${status.text}` });
}
