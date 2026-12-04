// Scenes node (canvas-nodes.md): one k-srow per scene with its status, a port on rows that own a Shots node;
// an approved scene without a Shots node shows Generate videos. Footer: Add scene.
import type { ReactNode } from 'react';
import { Icon } from '../../shell/icons';
import { pressKey } from '../../ui/pressKey';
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

/** One `k-srow` of the Scenes node. */
export function SceneRow({ row: r, generateLabel = 'Generate videos', onRow, onGenerateVideos }: SceneRowProps) {
  return (
    <div
      className={r.selected === true ? 'k-srow k-srow--selected' : 'k-srow'}
      data-scene={r.id}
      role="button"
      tabIndex={0}
      onClick={() => onRow?.(r.id)}
      onKeyDown={(e) => pressKey(e, () => onRow?.(r.id))}
    >
      <span className="k-srow__no">{r.no}</span>
      <div className="k-srow__main">
        <div className="k-srow__title">{r.title}</div>
        <div className="k-srow__meta">{r.meta}</div>
      </div>
      {r.status === 'generate' ? (
        <button
          className="k-btn k-btn--secondary k-btn--sm"
          type="button"
          onClick={(e) => {
            // The button belongs to the row, but pressing it must not also open the row's panel (R1).
            e.stopPropagation();
            onGenerateVideos?.(r.id);
          }}
        >
          {generateLabel}
        </button>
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
      <div className="k-node__foot">
        <span className="k-node__sub">{summary}</span>
        <span className="k-spacer" />
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onAddScene}>
          <Icon name="plus" size={15} />
          Add scene
        </button>
      </div>
    </NodeFrame>
  );
}
