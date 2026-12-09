// Video editor node (canvas-nodes.md): planned for v1.1 in the static handoff draw (dashed, no fill, disabled button). In port only.
// DL-134: with `onOpen` the node is live: no planned frame, no badge, the film's clip count as `sub`, and an Open editor button.
// The header glyph (scissors) has no SCREEN-MAP key, so none is drawn.
import { Button } from '../../ui/kit';
import { NodeFrame, type NodeViewProps } from './NodeFrame';

export interface EditorNodeViewProps extends NodeViewProps {
  sub?: string;
  canOpen?: boolean;
  onOpen?: () => void;
}

export function EditorNodeView({ sub, canOpen = false, onOpen, ...view }: EditorNodeViewProps) {
  if (onOpen === undefined) {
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
  return (
    <NodeFrame {...view} kind="editor" ports={{ in: true }} icon={null} title="Video editor" {...(sub === undefined ? {} : { sub })}>
      <div className="k-node__body">
        <div className="k-tracks">
          <div className="k-track" style={{ width: '90%' }} />
          <div className="k-track" style={{ width: '70%' }} />
          <div className="k-track" style={{ width: '80%' }} />
        </div>
        <div>Multi-track editor, assembled from the film&apos;s selected takes.</div>
      </div>
      <div className="k-node__foot" data-part="foot">
        <span className="k-spacer" />
        <Button variant="secondary" size="sm" isDisabled={!canOpen} onPress={onOpen}>
          Open editor
        </Button>
      </div>
    </NodeFrame>
  );
}
