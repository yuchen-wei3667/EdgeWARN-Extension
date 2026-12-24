import { browser } from '#imports';
import { Component, lazy, Suspense, useState, type ReactNode } from 'react';
import { activeAt } from '../../shared/alerts';
import { AlertBanner } from '../../shared/AlertBanner';
import { useExtras, useMinute, useRefresh, useSettings, useStored, useVisible } from '../../shared/hooks';
import { dashboardUrl } from '../../shared/links';
import { alertCheckItem, alertStatus, forLocation, isWeatherOld, timeText, weatherItem } from '../../shared/saved';
import { Segmented } from '../../shared/Segmented';
import { setSettings, type View } from '../../shared/settings';
import { UNAVAILABLE } from '../../shared/storm/text';
import { StormNotice } from '../../shared/StormNotice';
import { LEVELS, type Level } from '../../shared/widgets/arrangement';
import { Ambience } from './Ambience';

/** The map library is 1.5 MB, so only the Radar view loads it. */
const RadarView = lazy(() => import('./radar/RadarView'));

const VIEWS: { value: View; label: string }[] = [
  { value: 'ambience', label: 'Ambience' },
  { value: 'radar', label: 'Radar' },
];

const openSettings = () => void browser.runtime.openOptionsPage();

export default function App() {
  const settings = useSettings();
  const savedWeather = useStored(weatherItem);
  const savedCheck = useStored(alertCheckItem);
  const now = useMinute();
  const visible = useVisible();
  const [seen, setSeen] = useState(visible);
  if (visible && !seen) setSeen(true);
  const [radarProblem, setRadarProblem] = useState<string | null>(null);
  useRefresh(settings && settings.view === 'ambience' && settings.pageLevel === 'detailed');
  const { details, forecast } = useExtras(settings?.location ?? null, now);

  if (!settings || savedWeather === undefined || savedCheck === undefined) return null;

  const { location, view, stormNotice } = settings;
  const weather = forLocation(savedWeather, location);
  const check = forLocation(savedCheck, location);
  const status = alertStatus(location, savedCheck, now);
  const radar = view === 'radar' && radarProblem === null;

  const banners = (
    <>
      <AlertBanner alerts={activeAt(check?.alerts ?? [], now)} settings={settings} now={now} />
      {stormNotice.enabled && <StormNotice forecast={forecast} settings={settings} />}
    </>
  );
  const chooseView = (next: View) => {
    setRadarProblem(null);
    void setSettings({ view: next });
  };

  const foot = (
    <footer className="foot">
      <div className="foot-start">
        <a className="site" href={dashboardUrl(settings.server, location)}>
          <img src="/icon/48.png" alt="" width="24" height="24" />
          Open EdgeWARN
        </a>
        <div className="updated">
          {weather && !radar && (isWeatherOld(weather, now)
            ? <p className="notice">Old weather, from {savedTime(weather.fetchedAt, now)}</p>
            : <p>Updated {timeText(weather.fetchedAt)}</p>)}
          {check && !status.ok && <p className="notice">{status.text}</p>}
          {location && stormNotice.enabled && (!forecast || forecast.level === null) && <p className="notice">{UNAVAILABLE}</p>}
        </div>
      </div>
      <Segmented label="View" options={VIEWS} value={radar ? 'radar' : 'ambience'} onChange={chooseView} />
      <div className="foot-end">
        {!radar && location && (
          <label className="detail">
            Detail
            <select value={settings.pageLevel} onChange={({ target }) => void setSettings({ pageLevel: target.value as Level })}>
              {LEVELS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
        <button type="button" className="text-button" onClick={openSettings}>Settings</button>
      </div>
    </footer>
  );

  if (radar) {
    return (
      <div className="page over-map" data-ink="light">
        {banners}
        {/* A tab opened in the background waits until someone looks at it. */}
        <RadarBoundary onProblem={setRadarProblem}>
          <Suspense fallback={<div className="radar" />}>
            {seen ? <RadarView settings={settings} now={now} onProblem={setRadarProblem} /> : <div className="radar" />}
          </Suspense>
        </RadarBoundary>
        {foot}
      </div>
    );
  }
  return (
    <Ambience settings={settings} weather={weather} details={details} forecast={forecast} now={now} foot={foot} onSetLocation={openSettings}>
      {banners}
      {radarProblem !== null && view === 'radar' && (
        <p className="radar-problem" role="status">
          {radarProblem} Showing Ambience instead.{' '}
          <button type="button" className="text-button" onClick={() => setRadarProblem(null)}>Try radar again</button>
        </p>
      )}
    </Ambience>
  );
}

/** Catches a map that fails to load or crashes, so the page can fall back to Ambience. */
class RadarBoundary extends Component<{ onProblem: (problem: string) => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error('[EdgeWARN] radar view failed', error);
    this.props.onProblem('The radar map couldn’t load.');
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function savedTime(time: number, now: number): string {
  const sameDay = new Date(time).toDateString() === new Date(now).toDateString();
  return sameDay ? timeText(time) : `${new Date(time).toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeText(time)}`;
}
