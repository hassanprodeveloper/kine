// Take strip of the detail overlay (TakeStrip.md): a kit GridList of `k-take` items; the selected one is outlined in brand-mark.
// The kit list moves between takes with the arrow keys, Home and End and selects on focus move; Esc is handled by the overlay's Modal.
import { Button, GridList, GridListItem } from '../ui/kit';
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
  const canRestore = onRestore !== undefined && currentId !== undefined && currentId !== selectedId;
  const others = onCompare === undefined ? [] : takes.filter((t) => t.id !== selectedId);
  return (
    <>
      <GridList
        className={`react-aria-GridList ${styles['takes']}`}
        aria-label="Takes"
        data-testid="take-strip"
        layout="grid"
        orientation="horizontal"
        selectionMode="single"
        selectionBehavior="replace"
        disallowEmptySelection
        escapeKeyBehavior="none"
        selectedKeys={[selectedId]}
        onSelectionChange={(keys) => {
          const id = keys === 'all' ? undefined : [...keys][0];
          if (typeof id === 'string') onSelect(id);
        }}
      >
        {takes.map((t) => (
          <GridListItem key={t.id} id={t.id} textValue={`Take ${t.number}`} className={`react-aria-GridListItem ${t.id === selectedId ? 'k-take k-take--selected' : 'k-take'} ${styles['take']}`}>
            <span className="k-take__thumb" aria-hidden="true" />
            <span>{`Take ${t.number}`}</span>
            <span>{kindLabel(t.kind)}</span>
          </GridListItem>
        ))}
      </GridList>
      {canRestore || others.length > 0 ? (
        <div className={styles['stripActions']}>
          {canRestore ? <Button onPress={() => onRestore(selectedId)}>Restore</Button> : null}
          {others.map((t) => (
            <Button key={t.id} onPress={() => onCompare?.(t.id)}>{`Compare with Take ${t.number}`}</Button>
          ))}
        </div>
      ) : null}
    </>
  );
}
