import type { FormEvent, ReactNode } from 'react';

/** One setting: its name on the left, its controls on the right. */
export function Section({ title, children, onSubmit }: { title: string; children: ReactNode; onSubmit?: () => void }) {
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit?.();
  };
  return (
    <form className="section" onSubmit={submit} aria-label={title}>
      <h2>{title}</h2>
      <div className="controls">{children}</div>
    </form>
  );
}
