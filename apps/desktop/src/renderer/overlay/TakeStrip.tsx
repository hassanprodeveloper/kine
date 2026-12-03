// Take strip of the detail overlay (TakeStrip.md): `k-takes` with `k-take` items; the selected one is outlined in brand-mark.
// Arrow keys move between takes (Left/Right, Home/End); Esc is handled by the screen that owns the overlay.
import { useRef, type KeyboardEvent } from 'react';
import { Button } from '../ui';
import styles from './Overlay.module.css';

export interface StripTake {
  id: string;
  number: number;
  kind: 'draft' | 'final' | 'standard';
}

/** "Draft" for a draft take, "Final" for every other kind. */
export const kindLabel = (kind: StripTake['kind']): string => (kind === 'draft' ? 'Draft' : 'Final');

/** The index an arrow key moves to, or null for any other key. Clamped at both ends. */
export function nextIndex(key: string, at: number, count: number): number | null {
  if (count === 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return Math.min(at + 1, count - 1);
  if (key === 'ArrowLeft' || key === 'ArrowUp') return Math.max(at - 1, 0);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export interface TakeStripProps {
  takes: StripTake[];
  selectedId: string;
  onSelect(id: string): void;
  /** DL-99 (5): the card's current take; "Restore" is offered for the shown take when it is another one. */
  currentId?: string;
  onRestore?(id: string): void;
  /** Compare the shown take with another one of the card. */
  onCompare?(otherId: string): void;
}

export default function TakeStrip({ takes, selectedId, onSelect, currentId, onRestore, onCompare }: TakeStripProps) {
  const root = useRef<HTMLDivElement>(null);
  const at = Math.max(
    takes.findIndex((t) => t.id === selectedId),
    0,
  );
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
    const to = nextIndex(e.key, at, takes.length);
    const target = to === null ? undefined : takes[to];
    if (target === undefined) return;
    e.preventDefault();
    onSelect(target.id);
    root.current?.querySelectorAll<HTMLElement>('.k-take')[to ?? 0]?.focus();
  };
  const canRestore = onRestore !== undefined && currentId !== undefined && currentId !== selectedId;
  const others = onCompare === undefined ? [] : takes.filter((t) => t.id !== selectedId);
  return (
    <>
    <div ref={root} className="k-takes" role="group" aria-label="Takes" data-testid="take-strip" onKeyDown={onKeyDown}>
      {takes.map((t, i) => (
        <button
          key={t.id}
          type="button"
          className={t.id === selectedId ? 'k-take k-take--selected' : 'k-take'}
          aria-pressed={t.id === selectedId}
          tabIndex={i === at ? 0 : -1}
          onClick={() => onSelect(t.id)}
        >
          <span className="k-take__thumb" aria-hidden="true" />
          <span>{`Take ${t.number}`}</span>
          <span>{kindLabel(t.kind)}</span>
        </button>
      ))}
    </div>
    {canRestore || others.length > 0 ? (
      <div className={styles['stripActions']}>
        {canRestore ? <Button onClick={() => onRestore(selectedId)}>Restore</Button> : null}
        {others.map((t) => (
          <Button key={t.id} onClick={() => onCompare?.(t.id)}>{`Compare with Take ${t.number}`}</Button>
        ))}
      </div>
    ) : null}
    </>
  );
}
