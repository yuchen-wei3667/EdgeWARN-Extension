import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { moved, widgetLabel, type Placed, type WidgetId } from '../../shared/widgets/arrangement';
import { rubberband, spring } from './spring';

interface Drag {
  id: WidgetId;
  from: number;
  to: number;
  startY: number;
  height: number;
}

/** The level's widgets: a switch to show each one, and a handle to move it. */
export function WidgetList({ placed, stormOn, onChange }: { placed: Placed[]; stormOn: boolean; onChange: (next: Placed[]) => void }) {
  // The list keeps its own copy, so a dropped row does not jump back while the setting saves.
  const [rows, setRows] = useState(placed);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [said, setSaid] = useState('');
  const list = useRef<HTMLUListElement>(null);
  const offset = useRef(0);
  const history = useRef<{ y: number; at: number }[]>([]);
  const stopSpring = useRef(() => {});
  /** Where a row that just changed place was on screen, so it can travel from there. */
  const landing = useRef<{ id: WidgetId; top: number; velocity: number } | null>(null);
  const focusId = useRef<WidgetId | null>(null);

  const saved = JSON.stringify(placed);
  const [lastSaved, setLastSaved] = useState(saved);
  if (saved !== lastSaved) {
    setLastSaved(saved);
    if (!drag) setRows(placed);
  }

  const element = (id: WidgetId) => list.current?.querySelector<HTMLElement>(`[data-id="${id}"]`) ?? null;

  // After the rows change order, spring the moved one from where it was to its new place.
  useLayoutEffect(() => {
    const land = landing.current;
    const row = land && element(land.id);
    if (!land || !row) return;
    landing.current = null;
    row.style.transform = '';
    const from = land.top - row.getBoundingClientRect().top;
    row.dataset.moving = '';
    stopSpring.current = spring({ from, velocity: land.velocity }, (y) => { row.style.transform = `translateY(${y}px)`; }, () => {
      row.style.transform = '';
      delete row.dataset.moving;
    });
    if (focusId.current) row.querySelector<HTMLElement>('.handle')?.focus();
    focusId.current = null;
  });

  function commit(next: Placed[]) {
    setRows(next);
    onChange(next);
  }

  function announce(id: WidgetId, to: number) {
    setSaid(`${widgetLabel(id)}, ${to + 1} of ${rows.length}`);
  }

  function grab(event: PointerEvent<HTMLButtonElement>, id: WidgetId, from: number) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    stopSpring.current();
    offset.current = 0;
    history.current = [{ y: event.clientY, at: event.timeStamp }];
    setDrag({ id, from, to: from, startY: event.clientY, height: element(id)!.offsetHeight });
  }

  function follow({ clientY, timeStamp }: PointerEvent) {
    if (!drag) return;
    history.current = [...history.current.filter(({ at }) => timeStamp - at < 80), { y: clientY, at: timeStamp }];
    const raw = clientY - drag.startY;
    const highest = -drag.from * drag.height;
    const lowest = (rows.length - 1 - drag.from) * drag.height;
    offset.current = raw < highest ? highest + rubberband(raw - highest, drag.height) : raw > lowest ? lowest + rubberband(raw - lowest, drag.height) : raw;
    // Straight to the element: the row must stay under the finger, and a render per move would lag.
    element(drag.id)!.style.transform = `translateY(${offset.current}px)`;
    const to = Math.min(rows.length - 1, Math.max(0, drag.from + Math.round(offset.current / drag.height)));
    if (to !== drag.to) setDrag({ ...drag, to });
  }

  function drop() {
    if (!drag) return;
    const first = history.current[0]!;
    const last = history.current.at(-1)!;
    const velocity = last.at > first.at ? ((last.y - first.y) / (last.at - first.at)) * 1000 : 0;
    landing.current = { id: drag.id, top: element(drag.id)!.getBoundingClientRect().top, velocity };
    setDrag(null);
    if (drag.to !== drag.from) {
      commit(moved(rows, drag.from, drag.to));
      announce(drag.id, drag.to);
    }
  }

  function nudge(event: KeyboardEvent, id: WidgetId, from: number) {
    const by = { ArrowUp: -1, ArrowDown: 1 }[event.key];
    if (!by) return;
    event.preventDefault();
    const to = from + by;
    if (to < 0 || to >= rows.length) return;
    stopSpring.current();
    landing.current = { id, top: element(id)!.getBoundingClientRect().top, velocity: 0 };
    focusId.current = id;
    commit(moved(rows, from, to));
    announce(id, to);
  }

  /** How far a row steps aside for the dragged one. */
  function aside(index: number): number {
    if (!drag || index === drag.from) return 0;
    if (index > drag.from && index <= drag.to) return -drag.height;
    if (index < drag.from && index >= drag.to) return drag.height;
    return 0;
  }

  return (
    <>
      <ul ref={list} className="widget-list" data-dragging={drag ? true : undefined}>
        {rows.map(({ id, shown }, index) => (
          <li key={id} data-id={id} data-held={drag?.id === id || undefined} style={drag && drag.id !== id ? { transform: `translateY(${aside(index)}px)` } : undefined}>
            <button
              type="button"
              className="handle"
              aria-label={`Move ${widgetLabel(id)}`}
              onPointerDown={(event) => grab(event, id, index)}
              onPointerMove={follow}
              onPointerUp={drop}
              onPointerCancel={drop}
              onKeyDown={(event) => nudge(event, id, index)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M3 5.5h10M3 10.5h10" /></svg>
            </button>
            <label>
              <span>{widgetLabel(id)}{id === 'storm' && !stormOn && <span className="help"> Needs early storm notice</span>}</span>
              <input type="checkbox" className="switch" checked={shown} onChange={() => commit(rows.map((row) => (row.id === id ? { ...row, shown: !shown } : row)))} />
            </label>
          </li>
        ))}
      </ul>
      <p className="hidden" aria-live="polite">{said}</p>
    </>
  );
}
