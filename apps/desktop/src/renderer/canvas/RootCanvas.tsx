// Root canvas (13 §3, §8): renders the root nodes the store holds; nothing here knows which types exist (Q-1-48).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlow, useNodesState, type Edge, type Node, type NodeChangeset } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { Network } from 'lucide-react';
import { getKine } from '../kine';
import { ICON_STROKE } from '../shell/icons';
import { kineStore, useKine } from '../store';
import { Badge, EmptyState } from '../ui';
import { deriveEdges, edgeTypes } from './live/edges';
import { CANVAS_FLOW_PROPS } from './live/flow';
import { useMovingFlag } from './live/moving';
import { nodeTypes } from './nodeTypes';
import styles from './RootCanvas.module.css';

/** 13 §8: position commits are debounced. */
export const POSITION_DEBOUNCE_MS = 300;

interface StoreNode {
  id: string;
  type: string;
  canvas: string;
  x: number;
  y: number;
}

/**
 * Root-canvas nodes from the `nodes` entity slice; `data = { id }` only (13 §8).
 * A node whose type and position did not change keeps its previous object (and so its `data`): React Flow and the
 * memoised node components then skip it, and one `node.update` re-renders one node, not every node (Q-1-106).
 */
export function toFlowNodes(entities: Record<string, unknown>, prev: readonly Node[] = []): Node[] {
  const before = new Map(prev.map((n) => [n.id, n]));
  // The record key is the id: a node created by a `node.upserted` event carries only its patch fields.
  return (Object.entries(entities) as [string, Omit<StoreNode, 'id'>][])
    .filter(([, n]) => n.canvas === 'root')
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, n]) => {
      const old = before.get(id);
      if (old?.dragging === true) return old; // the live drag position wins over the store
      if (old !== undefined && old.type === n.type && old.position.x === n.x && old.position.y === n.y) return old;
      return { id, type: n.type, position: { x: n.x, y: n.y }, data: { id } };
    });
}

export interface TimerApi {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

type Move = { id: string; x: number; y: number };

/**
 * One pending commit per node: the last position inside the window wins, and one `node.update` goes out.
 * A rejected commit is reported through `onError` (the caller reverts the node), never swallowed.
 */
export function createPositionCommitter(
  send: (u: Move) => void | Promise<unknown>,
  timers: TimerApi = globalThis as unknown as TimerApi,
  delayMs = POSITION_DEBOUNCE_MS,
  onError?: (err: unknown, move: Move) => void,
) {
  const pending = new Map<string, { handle: unknown; x: number; y: number }>();
  const fire = (id: string): void => {
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    const move = { id, x: p.x, y: p.y };
    const fail = (err: unknown): void => onError?.(err, move);
    try {
      void Promise.resolve(send(move)).catch(fail);
    } catch (err) {
      fail(err);
    }
  };
  return {
    schedule(id: string, x: number, y: number): void {
      const prev = pending.get(id);
      if (prev) timers.clearTimeout(prev.handle);
      pending.set(id, { handle: timers.setTimeout(() => fire(id), delayMs), x, y });
    },
    /** Sends what is still waiting (unmount must not lose a move). */
    flush(): void {
      for (const [id, p] of [...pending]) {
        timers.clearTimeout(p.handle);
        fire(id);
      }
    },
  };
}

/** Wraps a send so `onOk` runs after it resolves; a rejection passes through untouched. */
export function clearOnSuccess<A, R>(send: (a: A) => Promise<R>, onOk: () => void): (a: A) => Promise<R> {
  return (a) =>
    send(a).then((r) => {
      onOk();
      return r;
    });
}

export function RootCanvas({ projectId }: { projectId: string }) {
  const stored = useKine((s) => s.entities['nodes']);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(toFlowNodes(stored ?? {}));
  const [saveError, setSaveError] = useState<string | null>(null);
  const moving = useMovingFlag<HTMLDivElement>();
  useEffect(() => {
    setNodes((prev) => toFlowNodes(stored ?? {}, prev));
  }, [stored, setNodes]);
  // Pipeline edges (canvas-nodes.md); the same array while the edge set is unchanged.
  const edgesRef = useRef<Edge[]>([]);
  const edges = useMemo(() => (edgesRef.current = deriveEdges(stored ?? {}, edgesRef.current)), [stored]);

  const committer = useMemo(
    () =>
      createPositionCommitter(
        // A later successful commit clears an earlier failure alert (a rejection still reaches `onError`).
        clearOnSuccess(({ id, x, y }) => getKine().command('node.update', { id, x, y }, `project:${projectId}`), () => setSaveError(null)),
        undefined,
        POSITION_DEBOUNCE_MS,
        (err) => {
          // The engine kept the old position: show it again and say so.
          setNodes((prev) => toFlowNodes(kineStore.getState().entities['nodes'] ?? {}, prev));
          setSaveError(err instanceof Error ? err.message : String(err));
        },
      ),
    [projectId, setNodes],
  );
  useEffect(() => committer.flush, [committer]);

  const latest = useRef(nodes);
  useEffect(() => {
    latest.current = nodes;
  });
  const handleChanges = useCallback(
    (changes: NodeChangeset<Node>) => {
      onNodesChange(changes);
      for (const c of changes.getByType('position')) {
        if (c.dragging === true && c.position) committer.schedule(c.id, c.position.x, c.position.y);
        // The final change of a drag carries `dragging: false` and no position: commit the last known one.
        if (c.dragging === false) {
          const n = latest.current.find((x) => x.id === c.id);
          if (n) committer.schedule(c.id, n.position.x, n.position.y);
        }
      }
    },
    [onNodesChange, committer],
  );

  if (nodes.length === 0) {
    return (
      <div className={`k-canvas ${styles['canvas']}`}>
        <EmptyState icon={<Network size={16} strokeWidth={ICON_STROKE} />} title="Nothing on the canvas yet" subtitle="Your project's nodes will appear here." />
      </div>
    );
  }
  return (
    <div ref={moving.ref} className={styles['canvas']} data-testid="root-canvas">
      {saveError !== null ? (
        <div className={styles['alert']} role="alert">
          <Badge tone="danger">{`Couldn't save the position: ${saveError}`}</Badge>
        </div>
      ) : null}
      {/* CanvasSurface.md: the surface is k-canvas (canvas-bg + canvas-dot grid), not React Flow's <Background>. */}
      <ReactFlow
        className={`k-canvas ${styles['flow']}`}
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleChanges}
        onMoveStart={moving.onMoveStart}
        onMoveEnd={moving.onMoveEnd}
        {...CANVAS_FLOW_PROPS}
      />
    </div>
  );
}
