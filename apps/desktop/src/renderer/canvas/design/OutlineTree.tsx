// The canvas outline, k-tree (OutlineTree.md; markup from reference/canvas-app-view.html).
// Pipeline stages, then scenes, then shots, indented 16px per level, a state dot at the right.
// Clicking a row selects it and asks the canvas to pan to that node (C8).
import type { KeyboardEvent } from 'react';
import { Icon, type IconKey } from '../../shell/icons';

/** Dot colour per state, as the reference draws it: ready `success`, running `brand-mark`. No dot when absent. */
export type OutlineState = 'ok' | 'run';

const DOT: Record<OutlineState, string> = { ok: 'var(--success)', run: 'var(--brand-mark)' };

export interface OutlineRow {
  /** The canvas node this row stands for; passed to `onSelect`. */
  id: string;
  label: string;
  /** SCREEN-MAP key; null draws no glyph (the reference glyph has no key). */
  icon: IconKey | null;
  /** 0 pipeline stage, 1 scene, 2 shot. */
  depth: 0 | 1 | 2;
  state?: OutlineState;
}

export interface OutlineTreeProps {
  rows: readonly OutlineRow[];
  selectedId: string | null;
  /** Select the row and pan the canvas to its node. */
  onSelect(id: string): void;
}

export function OutlineTree({ rows, selectedId, onSelect }: OutlineTreeProps) {
  const key = (e: KeyboardEvent, id: string): void => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onSelect(id);
    }
  };
  return (
    <div className="k-tree" role="tree" aria-label="Outline">
      {rows.map((r) => {
        const selected = r.id === selectedId;
        return (
          <div
            key={r.id}
            className={selected ? 'k-tree__row k-tree__row--selected' : 'k-tree__row'}
            style={{ paddingLeft: 8 + 16 * r.depth }}
            role="treeitem"
            aria-selected={selected}
            aria-level={r.depth + 1}
            tabIndex={0}
            data-outline={r.id}
            onClick={() => onSelect(r.id)}
            onKeyDown={(e) => key(e, r.id)}
          >
            {r.icon !== null && <Icon name={r.icon} size={15} />}
            <span className="k-tree__label">{r.label}</span>
            {r.state !== undefined && <span className="k-dot" style={{ color: DOT[r.state] }} />}
          </div>
        );
      })}
    </div>
  );
}
