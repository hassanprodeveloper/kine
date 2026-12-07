// Sequence heading rows of the Scenes list (DL-106 (4)(6); not drawn, nearest pattern: the `k-menu__head` section heading of the
// reference, with the `k-srow__meta` count). The act heading spans the sequences that share an act label.
import { SequenceMenu, type SequenceAction, type SequenceRef } from './SequenceMenu';

/** The list-row heights the windowed list reserves for the heading rows (one `k-srow` line each). */
export const HEADING_HEIGHT = 36;

export const sceneCount = (n: number): string => `${n} ${n === 1 ? 'scene' : 'scenes'}`;

export function ActHeading({ label }: { label: string }) {
  return (
    <div className="k-menu__head" data-testid="act-heading" style={{ height: HEADING_HEIGHT, display: 'flex', alignItems: 'flex-end' }}>
      {label}
    </div>
  );
}

export interface SequenceHeadingProps {
  sequence: SequenceRef;
  count: number;
  first: boolean;
  onAction(a: SequenceAction): void;
}

export function SequenceHeading({ sequence, count, first, onAction }: SequenceHeadingProps) {
  return (
    <div className="k-srow" data-testid="sequence-heading" data-sequence={sequence.id} style={{ height: HEADING_HEIGHT }}>
      <div className="k-srow__main">
        <div className="k-srow__title">{sequence.title === '' ? 'Untitled sequence' : sequence.title}</div>
      </div>
      <span className="k-srow__meta">{sceneCount(count)}</span>
      <SequenceMenu target={{ kind: 'sequence', sequence, first }} onAction={onAction} />
    </div>
  );
}
