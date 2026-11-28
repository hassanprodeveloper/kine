// Shots node (13 §4): the root-canvas entry of one scene's shots canvas (`canvas = scene:<id>`). It holds no shots itself;
// "Open shots" shows the scene canvas (13 §3). `data = { id }` only (13 §8). Drawn with the design's k-node frame (Node.md):
// header (film icon, title, state badge), body, footer. The design's k-node--shots strip lives on the per-scene canvas
// here (MIGRATION.md §2, §6), so this node takes the default node width, not the 828 px strip width.
// C7: below 40% zoom it renders its header only.
import { memo } from 'react';
import { useViewportStore, type Node, type NodeProps } from '@xyflow/react';
import { Icon } from '../shell/icons';
import { openScene, useEntity } from '../store';
import { Badge, Button } from '../ui';
import { LOD_ZOOM } from '../cards/GenerationCard';
import { toneForState } from '../canvas/nodeTypes';

export interface ShotsNodeViewProps {
  state: string | undefined;
  slugline: string | null;
  /** Below 40% zoom: header only (C7). */
  lod?: boolean;
  onOpen(): void;
}

export function ShotsNodeView({ state, slugline, lod = false, onOpen }: ShotsNodeViewProps) {
  return (
    <div className="k-node" data-testid="shots-node" data-lod={lod ? '' : undefined}>
      <div className="k-node__head">
        <span style={{ color: 'var(--text-secondary)' }}>
          <Icon name="film" size={16} />
        </span>
        <span className="k-node__title">Shots</span>
        <Badge tone={toneForState(state)}>{state ?? ''}</Badge>
      </div>
      {lod ? null : (
        <>
          <div className="k-node__body">{slugline === null || slugline.trim() === '' ? 'Untitled scene' : slugline}</div>
          <div className="k-node__foot">
            <span className="k-spacer" />
            <Button variant="primary" className="k-btn--sm nodrag" onClick={onOpen}>
              Open shots
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

type ShotsFlowNode = Node<{ id: string }>;

export default memo(function ShotsNode({ data }: NodeProps<ShotsFlowNode>) {
  const id = data.id;
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const sceneId = useEntity<{ ref_id?: string | null }, string | null>('nodes', id, (n) => n?.ref_id ?? null);
  const slugline = useEntity<{ slugline?: string | null }, string | null>('scenes', sceneId ?? '', (s) => s?.slugline ?? null);
  const lod = useViewportStore((s) => s.transform[2] < LOD_ZOOM);
  return <ShotsNodeView state={state} slugline={slugline} lod={lod} onOpen={() => sceneId !== null && openScene(sceneId)} />;
});
