// Video editor node (canvas-nodes.md): planned for v1.1, dashed, no fill, disabled button. In port only.
// The header glyph (scissors) has no SCREEN-MAP key, so none is drawn.
import { Button } from '../../ui/kit';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

export function EditorNodeView(view: NodeViewProps) {
  return (
    <NodeFrame
      {...view}
      kind="editor"
      frame="planned"
      ports={{ in: true }}
      icon={null}
      title="Video editor"
      badge={{ tone: 'neutral', icon: 'clock', label: 'Planned · v1.1' }}
    >
      <div className="k-node__body">
        <div className="k-tracks">
          <div className="k-track" style={{ width: '90%' }} />
          <div className="k-track" style={{ width: '70%' }} />
          <div className="k-track" style={{ width: '80%' }} />
        </div>
        <div>Multi-track editor. Opens with the film already assembled from the Film node.</div>
      </div>
      <div className="k-node__foot" data-part="foot">
        <span className="k-spacer" />
        <Button variant="secondary" size="sm" isDisabled>
          Open editor
        </Button>
      </div>
    </NodeFrame>
  );
}
