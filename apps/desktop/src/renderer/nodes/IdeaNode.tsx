// Idea node (W1, W5, canvas-nodes.md "Idea"): logline, structure and chips, footer Edit and Regenerate. It renders only when an
// `idea` node exists; a new project has none and opens at Script in paste mode (Skip, W5). There is no idea table, so the
// content is read from the store's `ideas` slice (by node id); how an Idea is created is Unspecified (U20), and Edit and
// Regenerate render as drawn and do nothing. `data = { id }` only (13 §8).
import { memo } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { useEntity } from '../store';
import { useLowDetail } from '../canvas/live/lod';
import { IdeaNode as IdeaNodeView } from '../canvas/design/IdeaNode';
import type { BadgeSpec } from '../canvas/design/Badge';

export interface IdeaContent {
  logline: string;
  /** "3 acts · 9 beats". */
  structure: string;
  /** Genre, tone, length, audience. */
  chips: string[];
}

const READY: BadgeSpec = { tone: 'success', icon: 'check', label: 'Ready' };

type IdeaFlowNode = Node<{ id: string }>;

export default memo(function IdeaNode({ data, selected }: NodeProps<IdeaFlowNode>) {
  const lod = useLowDetail();
  const idea = useEntity<IdeaContent>('ideas', data.id);
  return (
    <div data-testid="idea-node" data-node-id={data.id}>
      <IdeaNodeView
        selected={selected === true}
        lod={lod}
        badge={READY}
        logline={idea?.logline ?? ''}
        structure={idea?.structure ?? ''}
        chips={idea?.chips ?? []}
      />
    </div>
  );
});
