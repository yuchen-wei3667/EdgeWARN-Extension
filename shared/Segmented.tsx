import { useId, type CSSProperties } from 'react';
import './segmented.css';

/** One choice from a few, all visible. Radio buttons underneath, so arrow keys and screen readers work as usual. */
export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const name = useId();
  const place = { '--count': options.length, '--index': options.findIndex((option) => option.value === value) } as CSSProperties;
  return (
    <div className="segmented" role="radiogroup" aria-label={label} style={place}>
      {options.map((option) => (
        <label key={option.value}>
          <input type="radio" className="hidden" name={name} checked={option.value === value} onChange={() => onChange(option.value)} />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}
