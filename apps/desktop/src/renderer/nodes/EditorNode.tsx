// Video editor node (W7, canvas-nodes.md): planned for v1.1. Dashed, no fill, "Planned · v1.1", a disabled "Open editor".
// `data = { id }` only (13 §8); nothing is read from the store: the node is static.
import { memo } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { useLowDetail } from '../canvas/live/lod';
import { EditorNodeView } from '../canvas/design/EditorNodeView';

type EditorFlowNode = Node<{ id: string }>;

export default memo(function EditorNode({ data, selected }: NodeProps<EditorFlowNode>) {
  const lod = useLowDetail();
  return (
    <div data-testid="editor-node" data-node-id={data.id}>
      <EditorNodeView selected={selected === true} lod={lod} />
    </div>
  );
});
