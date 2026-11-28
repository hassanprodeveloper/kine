// Scene shots canvas (13 §3, §8): the `shot` nodes of one scene (`canvas = scene:<id>`), the add-shot form and Back.
// The scene's rows load lazily through `scene.snapshot` when it opens (13 §7); live changes arrive on the project stream.
import { useEffect, useMemo, useState } from 'react';
import { ReactFlow, useNodesState, type Node } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { ArrowLeft, Clapperboard } from 'lucide-react';
import type { SceneSnapshotResult } from '@kine/schema';
import { getKine } from '../kine';
import { closeScene, kineStore, useKine } from '../store';
import { Icon, ICON_STROKE } from '../shell/icons';
import { Badge, Button, EmptyState, Input, Panel, TextArea } from '../ui';
import { parseSeconds } from '../nodes/ShotCardNode';
import { CANVAS_FLOW_PROPS } from './live/flow';
import { useMovingFlag } from './live/moving';
import { nodeTypes } from './nodeTypes';
import styles from './SceneCanvas.module.css';

interface StoreNode {
  type: string;
  canvas: string;
  x: number;
  y: number;
}

/**
 * The nodes of one scene canvas; `data = { id }` only and an unchanged node keeps its object (13 §8, Q-1-106).
 */
export function toSceneNodes(entities: Record<string, unknown>, sceneId: string, prev: readonly Node[] = []): Node[] {
  const before = new Map(prev.map((n) => [n.id, n]));
  return (Object.entries(entities) as [string, Partial<StoreNode>][])
    .filter(([, n]) => n.canvas === `scene:${sceneId}`)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, n]) => {
      const old = before.get(id);
      const x = n.x ?? 0;
      const y = n.y ?? 0;
      if (old !== undefined && old.type === n.type && old.position.x === x && old.position.y === y) return old;
      return { id, type: n.type ?? 'default', position: { x, y }, data: { id } };
    });
}

type Rows = { id: string }[];
const merge = (into: Record<string, unknown> | undefined, rows: Rows): Record<string, unknown> => {
  const out = { ...into };
  for (const row of rows) out[row.id] = { ...(out[row.id] as object | undefined), ...row };
  return out;
};

/** Seeds a `scene.snapshot` into the entity slices (patches that arrived meanwhile are kept, snapshot fields win). */
export function seedScene(snap: SceneSnapshotResult): void {
  kineStore.setState((s) => ({
    entities: {
      ...s.entities,
      nodes: merge(s.entities['nodes'], snap.nodes),
      shots: merge(s.entities['shots'], snap.shots),
      cards: merge(s.entities['cards'], snap.cards),
      takes: merge(s.entities['takes'], snap.takes),
      attempts: merge(s.entities['attempts'], snap.attempts),
    },
  }));
}

const ICON = { size: 16, strokeWidth: ICON_STROKE } as const;
const DEFAULT_PROMPT = '';

export function SceneCanvas({ projectId, sceneId }: { projectId: string; sceneId: string }) {
  const stored = useKine((s) => s.entities['nodes']);
  const slugline = useKine((s) => (s.entities['scenes']?.[sceneId] as { slugline?: string | null } | undefined)?.slugline ?? null);
  // A stream reset re-seeds the slices without scene rows: the project row is new then, so load again.
  const projectRow = useKine((s) => s.entities['project']);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(toSceneNodes(stored ?? {}, sceneId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const moving = useMovingFlag<HTMLDivElement>();
  const [prompt, setPrompt] = useState(DEFAULT_PROMPT);
  const [duration, setDuration] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setLoadError(null);
    getKine()
      .query('scene.snapshot', { sceneId }, `project:${projectId}`)
      .then((snap) => live && seedScene(snap))
      .catch((err: unknown) => live && setLoadError(err instanceof Error ? err.message : String(err)));
    return () => void (live = false);
  }, [projectId, sceneId, projectRow]);

  useEffect(() => {
    setNodes((prev) => toSceneNodes(stored ?? {}, sceneId, prev));
  }, [stored, sceneId, setNodes]);

  const add = (): void => {
    const seconds = parseSeconds(duration);
    if (prompt.trim() === '') return setError('Write a prompt for the shot');
    if (seconds === 'invalid') return setError('Duration must be a positive number of seconds');
    setBusy(true);
    setError(null);
    getKine()
      .command('shot.create', { sceneId, prompt, durationSec: seconds }, `project:${projectId}`)
      .then(() => {
        setPrompt(DEFAULT_PROMPT);
        setDuration('');
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
      .finally(() => setBusy(false));
  };

  const title = useMemo(() => (slugline === null || slugline.trim() === '' ? 'Untitled scene' : slugline), [slugline]);

  return (
    <div ref={moving.ref} className={`k-canvas ${styles['canvas']}`} data-testid="scene-canvas">
      {nodes.length === 0 ? (
        <div className={styles['empty']}>
          <EmptyState icon={<Clapperboard {...ICON} />} title="No shots yet" subtitle="Add the first shot with a prompt and a duration." />
        </div>
      ) : (
        // CanvasSurface.md: the surface is k-canvas, not React Flow's <Background>; 13 §8: visible-only on shots canvases.
        <ReactFlow
          className="k-canvas"
          nodes={nodes}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onMoveStart={moving.onMoveStart}
          onMoveEnd={moving.onMoveEnd}
          onlyRenderVisibleElements
          {...CANVAS_FLOW_PROPS}
        />
      )}
      <Panel className={styles['panel']} data-testid="add-shot">
        <div className={styles['head']}>
          <Button variant="ghost" onClick={() => closeScene()}>
            <ArrowLeft {...ICON} /> Back
          </Button>
          <div className={styles['title']}>{title}</div>
        </div>
        <label className={styles['field']}>
          Prompt
          <TextArea value={prompt} onChange={(e) => setPrompt(e.target.value)} />
        </label>
        <label className={styles['field']}>
          Duration (seconds)
          <Input inputMode="decimal" value={duration} onChange={(e) => setDuration(e.target.value)} />
        </label>
        {error !== null || loadError !== null ? (
          <div role="alert">
            <Badge tone="danger">{error ?? loadError ?? ''}</Badge>
          </div>
        ) : null}
        <Button variant="primary" disabled={busy} onClick={add}>
          <Icon name="plus" size={16} /> Add shot
        </Button>
      </Panel>
    </div>
  );
}
