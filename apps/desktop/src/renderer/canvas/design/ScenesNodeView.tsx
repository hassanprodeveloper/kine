// Scenes node (canvas-nodes.md): one k-srow per scene with its status, a port on rows that own a Shots node;
// an approved scene without a Shots node shows Generate videos. Footer: Add scene.
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { Icon } from '../../shell/icons';
import { Button } from '../../ui/kit';
import { Badge, type BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

export interface SceneRowSpec {
  id: string;
  /** "S01". */
  no: string;
  title: string;
  /** "3 characters · Ferry deck · 1:12". */
  meta: string;
  /** Status badge, or 'generate' for an approved scene without a Shots node. */
  status: BadgeSpec | 'generate';
  /** The row has a Shots node and so an out port. */
  port: boolean;
  /** The scene whose panel is open: `k-srow--selected` (reference S05). */
  selected?: boolean;
  /** The row's source handle (live: a React Flow handle with the scene id as its id), drawn with the port. */
  handle?: ReactNode;
  /** The live row's sequence menu (V5-T07); absent in the drawn specimens. */
  action?: ReactNode;
}

export interface ScenesNodeViewProps extends NodeViewProps {
  badge: BadgeSpec;
  rows: readonly SceneRowSpec[];
  /** "58 more scenes". */
  more?: string;
  /** "64 scenes · 1 of 64 all approved". */
  summary: string;
  /** Label of the row button on an approved scene without a Shots node; the drawn "Generate videos" by default. */
  generateLabel?: string;
  /** Lets the live node draw the rows itself (a windowed list, 13 §8); each row is a `SceneRow`. */
  renderRows?(rows: readonly SceneRowSpec[]): ReactNode;
  onRow?(id: string): void;
  onGenerateVideos?(id: string): void;
  onAddScene?(): void;
}

interface SceneRowProps {
  row: SceneRowSpec;
  generateLabel?: string;
  onRow?(id: string): void;
  onGenerateVideos?(id: string): void;
}

/** Shift+F10 / ContextMenu on the row opens its Scene actions menu (A-U1-T02-3): the trigger is a sibling of the row button. */
function openRowMenu(e: KeyboardEvent<HTMLElement>): void {
  if (!((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu')) return;
  const trigger = e.currentTarget.querySelector<HTMLElement>('button[aria-label="Scene actions"]');
  if (trigger === null) return;
  e.preventDefault();
  trigger.click();
}

const NO_WRAP: CSSProperties = { whiteSpace: 'nowrap' };

const MAIN_BUTTON: CSSProperties = { flex: 1, minWidth: 0, height: '100%', justifyContent: 'flex-start', gap: 'var(--space-3)', padding: 0, textAlign: 'left', borderRadius: 'var(--radius-xs)' };

/** One `k-srow` of the Scenes node: the number, title and meta are one kit button (R1); the status, menus and port are its siblings. */
export function SceneRow({ row: r, generateLabel = 'Generate videos', onRow, onGenerateVideos }: SceneRowProps) {
  return (
    <div className={r.selected === true ? 'k-srow k-srow--selected' : 'k-srow'} data-scene={r.id} onKeyDown={openRowMenu} onContextMenu={(e) => {
      const trigger = e.currentTarget.querySelector<HTMLElement>('button[aria-label="Scene actions"]');
      if (trigger !== null) {
        e.preventDefault();
        trigger.click();
      }
    }}>
      <Button variant="quiet" aria-label={r.title} aria-current={r.selected === true ? 'true' : undefined} style={MAIN_BUTTON} onPress={() => onRow?.(r.id)}>
        <span className="k-srow__no">{r.no}</span>
        <span className="k-srow__main">
          <span className="k-srow__title" style={{ display: 'block' }}>{r.title}</span>
          <span className="k-srow__meta" style={{ display: 'block' }}>{r.meta}</span>
        </span>
      </Button>
      {r.status === 'generate' ? (
        <Button variant="secondary" size="sm" style={NO_WRAP} onPress={() => onGenerateVideos?.(r.id)}>
          {generateLabel}
        </Button>
      ) : (
        <Badge {...r.status} />
      )}
      {r.action}
      {r.port && <span className="k-port" />}
      {r.port && r.handle}
    </div>
  );
}

export function ScenesNodeView({ badge, rows, more, summary, generateLabel, renderRows, onRow, onGenerateVideos, onAddScene, ...view }: ScenesNodeViewProps) {
  return (
    <NodeFrame {...view} kind="scenes" ports={{ in: true }} icon="film" title="Scenes" badge={badge}>
      <div>
        {renderRows !== undefined
          ? renderRows(rows)
          : rows.map((r) => (
              <SceneRow key={r.id} row={r} {...(generateLabel !== undefined ? { generateLabel } : {})} {...(onRow !== undefined ? { onRow } : {})} {...(onGenerateVideos !== undefined ? { onGenerateVideos } : {})} />
            ))}
        {more !== undefined && (
          <div className="k-srow caption" style={{ height: 36, justifyContent: 'center', color: 'var(--text-muted)' }}>
            {more}
          </div>
        )}
      </div>
      <div className="k-node__foot" data-part="foot">
        <span className="k-node__sub">{summary}</span>
        <span className="k-spacer" />
        <Button variant="secondary" size="sm" style={NO_WRAP} onPress={onAddScene}>
          <Icon name="plus" size={15} />
          <span>Add scene</span>
        </Button>
      </div>
    </NodeFrame>
  );
}
