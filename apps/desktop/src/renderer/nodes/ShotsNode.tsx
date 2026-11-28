// Shots node (13 §4): the root-canvas entry of one scene's shots canvas (`canvas = scene:<id>`). It holds no shots itself;
// "Open shots" shows the scene canvas (13 §3). `data = { id }` only (13 §8).
import { memo } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { Clapperboard } from 'lucide-react';
import { openScene, useEntity } from '../store';
import { Badge, Button, Panel } from '../ui';
import { toneForState } from '../canvas/nodeTypes';
import styles from './ShotsNode.module.css';

const ICON = { size: 16, strokeWidth: 1.5 } as const;

export interface ShotsNodeViewProps {
  state: string | undefined;
  slugline: string | null;
  onOpen(): void;
}

export function ShotsNodeView({ state, slugline, onOpen }: ShotsNodeViewProps) {
  return (
    <Panel className={styles['node']} data-testid="shots-node">
      <div className={styles['head']}>
        <div className={styles['title']}>Shots</div>
        <Badge tone={toneForState(state)}>{state ?? ''}</Badge>
      </div>
      <div className={styles['hint']}>{slugline === null || slugline.trim() === '' ? 'Untitled scene' : slugline}</div>
      <Button variant="primary" className="nodrag" onClick={onOpen}>
        <Clapperboard {...ICON} /> Open shots
      </Button>
    </Panel>
  );
}

type ShotsFlowNode = Node<{ id: string }>;

export default memo(function ShotsNode({ data }: NodeProps<ShotsFlowNode>) {
  const id = data.id;
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const sceneId = useEntity<{ ref_id?: string | null }, string | null>('nodes', id, (n) => n?.ref_id ?? null);
  const slugline = useEntity<{ slugline?: string | null }, string | null>('scenes', sceneId ?? '', (s) => s?.slugline ?? null);
  return <ShotsNodeView state={state} slugline={slugline} onOpen={() => sceneId !== null && openScene(sceneId)} />;
});
