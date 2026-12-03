// Idea node (canvas-nodes.md): logline, structure, chips; Edit, Regenerate. Out port only.
import { Icon } from '../../shell/icons';
import type { BadgeSpec } from './Badge';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

export interface IdeaNodeProps extends NodeViewProps {
  badge: BadgeSpec;
  logline: string;
  /** "3 acts · 9 beats". */
  structure: string;
  /** Genre, tone, length, audience. */
  chips: readonly string[];
  onEdit?(): void;
  onRegenerate?(): void;
}

export function IdeaNode({ badge, logline, structure, chips, onEdit, onRegenerate, ...view }: IdeaNodeProps) {
  return (
    <NodeFrame {...view} kind="idea" ports={{ out: true }} icon="sparkle" title="Idea" sub="Optional" badge={badge}>
      <div className="k-node__body">
        <div>
          <div className="k-overline">Logline</div>
          <div style={{ marginTop: 4 }}>{logline}</div>
        </div>
        <div>
          <div className="k-overline">Structure</div>
          <div style={{ marginTop: 4 }}>{structure}</div>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {chips.map((c) => (
            <span className="k-mini" key={c}>
              {c}
            </span>
          ))}
        </div>
      </div>
      <div className="k-node__foot">
        <span className="k-spacer" />
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onEdit}>
          Edit
        </button>{' '}
        <button className="k-btn k-btn--secondary k-btn--sm" type="button" onClick={onRegenerate}>
          <Icon name="refresh" size={15} />
          Regenerate
        </button>
      </div>
    </NodeFrame>
  );
}
