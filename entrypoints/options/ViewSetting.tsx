import { useState } from 'react';
import { Segmented } from '../../shared/Segmented';
import { setSettings, type Settings, type View } from '../../shared/settings';
import { WIND_UNITS, type TemperatureUnit } from '../../shared/units';
import { arrangement, LEVELS, type Level, type Placed } from '../../shared/widgets/arrangement';
import { Section } from './Section';
import { WidgetList } from './WidgetList';

const VIEWS: { value: View; label: string }[] = [
  { value: 'ambience', label: 'Ambience' },
  { value: 'radar', label: 'Radar' },
];
const TEMPERATURES: { value: TemperatureUnit; label: string }[] = [
  { value: 'F', label: 'Fahrenheit' },
  { value: 'C', label: 'Celsius' },
];

function LevelField({ label, value, onChange }: { label: string; value: Level; onChange: (level: Level) => void }) {
  return (
    <div className="field">
      {label}
      <Segmented label={label} options={LEVELS} value={value} onChange={onChange} />
    </div>
  );
}

export function ViewSetting({ settings }: { settings: Settings }) {
  const { view, pageLevel, popupLevel, units } = settings;
  return (
    <Section title="View">
      <div className="field">
        New tabs open in
        <Segmented label="New tabs open in" options={VIEWS} value={view} onChange={(next) => void setSettings({ view: next })} />
      </div>
      <LevelField label="Detail in Ambience" value={pageLevel} onChange={(level) => void setSettings({ pageLevel: level })} />
      <LevelField label="Detail in the toolbar popup" value={popupLevel} onChange={(level) => void setSettings({ popupLevel: level })} />
      <div className="field">
        Temperature
        <Segmented label="Temperature" options={TEMPERATURES} value={units.temperature} onChange={(temperature) => void setSettings({ units: { ...units, temperature } })} />
      </div>
      <div className="field">
        Wind
        <Segmented label="Wind" options={WIND_UNITS} value={units.wind} onChange={(wind) => void setSettings({ units: { ...units, wind } })} />
      </div>
    </Section>
  );
}

export function WidgetSetting({ settings }: { settings: Settings }) {
  const [level, setLevel] = useState<Level>(settings.popupLevel);
  const placed = arrangement(level, settings.widgets);
  const save = (next: Placed[]) => void setSettings({ widgets: { ...settings.widgets, [level]: next } });
  const reset = () => {
    const { [level]: _, ...others } = settings.widgets;
    void setSettings({ widgets: others });
  };
  return (
    <Section title="Widgets">
      <Segmented label="Level to edit" options={LEVELS} value={level} onChange={setLevel} />
      <p className="help">Drag to reorder, or focus a handle and press the up and down arrow keys. The popup and Ambience share this order.</p>
      <WidgetList key={level} placed={placed} stormOn={settings.stormNotice.enabled} onChange={save} />
      <button type="button" className="button" disabled={!settings.widgets[level]} onClick={reset}>Reset this level</button>
    </Section>
  );
}
