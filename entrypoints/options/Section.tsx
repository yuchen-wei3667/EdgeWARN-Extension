import type { LucideIcon } from 'lucide-react';
import type { FormEvent, ReactNode } from 'react';

/** A titled card of rows, with an optional note under it. */
export function Section({ title, note, children, onSubmit }: { title: string; note?: ReactNode; children: ReactNode; onSubmit?: () => void }) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit?.();
  };
  return (
    <form className="section" onSubmit={submit} aria-label={title}>
      <h2>{title}</h2>
      <div className="card">{children}</div>
      {note && <p className="note">{note}</p>}
    </form>
  );
}

/** The coloured square that starts a row. */
export function Tile({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return <span className="tile" style={{ backgroundColor: color }}><Icon size={18} strokeWidth={2.25} aria-hidden="true" /></span>;
}
