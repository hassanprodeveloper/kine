// Scenes node (canvas-nodes.md): one k-srow per scene with its status, a port on rows that own a Shots node;
// an approved scene without a Shots node shows Generate videos. Footer: Add scene.
import { Icon } from '../../shell/icons';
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
}

export interface ScenesNodeViewProps extends NodeViewProps {
  badge: BadgeSpec;
  rows: readonly SceneRowSpec[];
  /** "58 more scenes". */
  more?: string;
  /** "64 scenes · 1 of 64 all approved". */
  summary: string;
  onRow?(id: string): void;
  onGenerateVideos?(id: string): void;
  onAddScene?(): void;
}

export function ScenesNodeView({ badge, rows, more, summary, onRow, onGenerateVideos, onAddScene, ...view }: ScenesNodeViewProps) {
  return (
    <NodeFrame {...view} kind="scenes" ports={{ in: true }} icon="film" title="Scenes" badge={badge}>
      <div>
        {rows.map((r) => (
          <div className="k-srow" key={r.id} data-scene={r.id} onClick={() => onRow?.(r.id)}>
            <span className="k-srow__no">{r.no}</span>
            <div className="k-srow__main">
              <div className="k-srow__title">{r.title}</div>
              <div className="k-srow__meta">{r.meta}</div>
            </div>
            {r.status === 'generate' ? (
              <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={() => onGenerateVideos?.(r.id)}>
                Generate videos
              </button>
            ) : (
              <Badge {...r.status} />
            )}
            {r.port && <span className="k-port" />}
          </div>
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
