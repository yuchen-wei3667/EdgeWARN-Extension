import { browser, defineBackground } from '#imports';
import { loadLocationAlerts } from '@edgewarn/web-utils/alerts/nws';
import { planNotifications, readAlerts, untilText, type ActiveAlert } from '../shared/alerts';
import { activeAt } from '../shared/alerts';
import { fetchDetails } from '../shared/details';
import { alertUrl, stormUrl } from '../shared/links';
import { hasRadar } from '../shared/mrms/files';
import {
  alertCheckItem,
  alertStatus,
  DETAILS_REFRESH_MS,
  detailsItem,
  forLocation,
  notifiedItem,
  REFRESH_DETAILS_MESSAGE,
  REFRESH_MESSAGE,
  STORM_CHECK_FAR_MS,
  STORM_CHECK_NEAR_MS,
  stormForecastItem,
  stormMemoryItem,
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
import { evaluateStorms, type StormForecast } from '../shared/storm/evaluate';
import { fetchStormInputs } from '../shared/storm/fetch';
import { planNotice } from '../shared/storm/notice';
import { noticeText } from '../shared/storm/text';
import { fetchWeather, nws, WEATHER_REFRESH_MS } from '../shared/weather';

/** A page that opens this soon after a check does not cause another one. */
const RECHECK_AFTER_MS = 30_000;
/** Alarms run a few seconds early or late. Without this, a 2-minute check could wait for the third minute. */
const ALARM_SLACK_MS = 15_000;
/** One at a time: a newer storm notice replaces the older one. */
const STORM_NOTIFICATION = 'storm-notice';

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
    if (message === REFRESH_MESSAGE || message === REFRESH_DETAILS_MESSAGE) void refresh();
    if (message === REFRESH_DETAILS_MESSAGE) void refreshDetails();
  });
  settingsItem.watch(() => void refresh());

  browser.notifications.onClicked.addListener((id) => void openNotification(id));
});

function startChecking() {
  void browser.alarms.create(CHECK_ALARM, { periodInMinutes: CHECK_INTERVAL_MINUTES });
  void refresh();
}

/** Runs one call at a time, so two triggers at once cannot notify twice. */
function oneAtATime(name: string, work: () => Promise<void>): () => Promise<void> {
  let queue = Promise.resolve();
  return () => {
    queue = queue.then(work).catch((error) => console.error(`[EdgeWARN] ${name} failed`, error));
    return queue;
  };
}

const refreshWeatherAndAlerts = oneAtATime('refresh', runRefresh);
const refreshStorms = oneAtATime('storm forecast', runStorms);
const refreshDetails = oneAtATime('detail refresh', runDetails);

/** The storm forecast has its own queue, so a slow download never holds up the next NWS alert check. */
async function refresh(): Promise<void> {
  await refreshWeatherAndAlerts();
  await refreshStorms();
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

async function runDetails(): Promise<void> {
  const { location } = await getSettings();
  if (!location) return;
  const current = forLocation(await detailsItem.getValue(), location);
  if (current && Date.now() - current.fetchedAt < DETAILS_REFRESH_MS) return;
  await detailsItem.setValue(await fetchDetails(location));
}

async function runStorms(): Promise<void> {
  const { location, stormNotice } = await getSettings();
  if (!location || !stormNotice.enabled || !hasRadar(location)) {
    // Turning it off, or moving, must not leave an old answer to come back to.
    if (await stormForecastItem.getValue()) await Promise.all([stormForecastItem.removeValue(), stormMemoryItem.removeValue()]);
    return;
  }
  const now = Date.now();
  const last = forLocation(await stormForecastItem.getValue(), location);
  const wait = last && !last.near && last.level !== null ? STORM_CHECK_FAR_MS : STORM_CHECK_NEAR_MS;
  if (last && now - last.checkedAt < wait - ALARM_SLACK_MS) return;

  const saved = await stormMemoryItem.getValue();
  const { forecast, memory } = evaluateStorms(await fetchStormInputs(location, now), saved?.storms ?? null, location, now);
  const { notify, state } = planNotice(forecast, saved?.notice ?? null, stormNotice.minLevel, await notifiedEvents(now));
  await stormForecastItem.setValue(forecast);
  if (notify) await showStormNotice(forecast);
  // Saved after showing, as for NWS alerts.
  await stormMemoryItem.setValue({ storms: memory, notice: state });
}

/** The events of active NWS alerts the user has had a notification for. */
async function notifiedEvents(now: number): Promise<string[]> {
  const [{ location }, saved, notified] = await Promise.all([getSettings(), alertCheckItem.getValue(), notifiedItem.getValue()]);
  const alerts = activeAt(forLocation(saved, location)?.alerts ?? [], now);
  return alerts.filter(({ id }) => id in notified).map(({ event }) => event);
}

async function showStormNotice(forecast: StormForecast): Promise<void> {
  const { title, detail, label } = noticeText(forecast);
  // Creating a notification with an ID on screen only updates it quietly, and this one is news.
  await browser.notifications.clear(STORM_NOTIFICATION);
  await browser.notifications.create(STORM_NOTIFICATION, {
    type: 'basic',
    iconUrl: browser.runtime.getURL('/icon/128.png'),
    title,
    message: label ? `${detail} ${label}.` : detail,
    priority: 2,
  });
  await playTone(toneFile('standard', false));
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

async function openNotification(id: string): Promise<void> {
  const { server, location } = await getSettings();
  const url = id === STORM_NOTIFICATION && location ? stormUrl(server, location) : alertUrl(server, id, location);
  // With no window open there is nowhere to put a tab.
  await browser.tabs.create({ url }).catch(() => browser.windows.create({ url }));
  await browser.notifications.clear(id);
}

async function showStatus(): Promise<void> {
  const { location } = await getSettings();
  const status = alertStatus(location, await alertCheckItem.getValue(), Date.now());
  await browser.action.setBadgeBackgroundColor({ color: '#fbbf24' });
  await browser.action.setBadgeTextColor({ color: '#0a1628' });
  await browser.action.setBadgeText({ text: status.ok ? '' : '!' });
  await browser.action.setTitle({ title: status.ok ? 'EdgeWARN' : `EdgeWARN: ${status.text}` });
}
