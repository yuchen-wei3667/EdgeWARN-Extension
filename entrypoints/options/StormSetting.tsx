import { hasRadar } from '../../shared/mrms/files';
import { setSettings, type Settings } from '../../shared/settings';
import { NOTICE_LEVELS, type NoticeLevel } from '../../shared/storm/levels';
import { Section } from './Section';

export function StormSetting({ settings }: { settings: Settings }) {
  const { stormNotice, location } = settings;
  const { enabled, minLevel } = stormNotice;
  return (
    <Section title="Early storm notice">
      <label className="toggle">
        Watch for approaching severe storms
        <input type="checkbox" className="switch" checked={enabled} onChange={() => void setSettings({ stormNotice: { ...stormNotice, enabled: !enabled } })} />
      </label>
      <p className="help">
        <strong>Experimental, not an NWS warning.</strong> EdgeWARN estimates the chance that severe hail, wind or a tornado
        reaches your location within an hour, from NOAA storm data. It can miss storms and warn about ones that never arrive.
        NWS alerts keep working either way.
      </p>
      <label className="field">
        Notify from
        <select value={minLevel} disabled={!enabled} onChange={({ target }) => void setSettings({ stormNotice: { ...stormNotice, minLevel: Number(target.value) as NoticeLevel } })}>
          {NOTICE_LEVELS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <p className="help">
        New tabs and the popup show every level. Checks use 10 to 20 MB an hour while a storm is within 200 miles, and much less otherwise.
      </p>
      {enabled && location && !hasRadar(location) && <p className="problem">There is no storm data for {location.name}. It covers the lower 48 states only.</p>}
    </Section>
  );
}
