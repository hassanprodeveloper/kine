// Idea node (canvas-nodes.md): logline, structure, chips; Edit, Regenerate. Out port only.
import { Icon } from '../../shell/icons';
import { Button } from '../../ui/kit';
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
          <div style={{ marginTop: 'var(--spacing-1)' }}>{logline}</div>
        </div>
        <div>
          <div className="k-overline">Structure</div>
          <div style={{ marginTop: 'var(--spacing-1)' }}>{structure}</div>
        </div>
        <div style={{ display: 'flex', gap: 'var(--spacing-2)', flexWrap: 'wrap' }}>
          {chips.map((c) => (
            <span className="k-mini" data-part="mini" key={c}>
              {c}
            </span>
          ))}
        </div>
      </div>
      <div className="k-node__foot" data-part="foot">
        <span className="k-spacer" />
        <Button size="sm" onPress={onEdit}>
          Edit
        </Button>{' '}
        <Button size="sm" onPress={onRegenerate}>
          <Icon name="refresh" size={15} />
          <span>Regenerate</span>
        </Button>
      </div>
    </NodeFrame>
  );
}
