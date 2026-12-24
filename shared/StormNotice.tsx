import { stormUrl } from './links';
import type { Settings } from './settings';
import type { StormForecast } from './storm/evaluate';
import { noticeText } from './storm/text';
import './storm-notice.css';

/** EdgeWARN's own storm forecast, from Monitor up. Navy, so it never looks like an NWS alert. */
export function StormNotice({ forecast, settings, newTab = false }: { forecast: StormForecast | null; settings: Settings; newTab?: boolean }) {
  // An NWS warning already has its own banner.
  if (!forecast?.level || forecast.warning) return null;
  const { title, detail, label } = noticeText(forecast);
  return (
    <a className="storm-notice" href={stormUrl(settings.server, forecast)} target={newTab ? '_blank' : undefined}>
      <strong>{title}</strong>
      <span>{detail}</span>
      <span className="storm-label">{label}</span>
    </a>
  );
}
