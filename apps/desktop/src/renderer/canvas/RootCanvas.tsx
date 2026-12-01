// Root canvas (13 §3, §8): renders the root nodes the store holds; nothing here knows which types exist (Q-1-48).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ReactFlow, useNodesState, useReactFlow, useViewportStore, type Edge, type Node, type NodeChangeset } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { getKine } from '../kine';
import { kineStore, select, useKine } from '../store';
import { Badge, EmptyState } from '../ui';
import { deriveEdges, edgeTypes } from './live/edges';
import { CANVAS_FLOW_PROPS, FIT_VIEW_OPTIONS, RESET_ZOOM, dragProps, openingViewProps, type CanvasTool as DragTool } from './live/flow';
import { registerNodeFocuser } from './live/focus';
import { isArrowKey, neighborNode, openFocusedNode } from './live/node-focus';
import { actionForKey, isTypingTarget, shortcutCaps } from './live/keys';
import { useMovingFlag } from './live/moving';
import { nodeTypes } from './nodeTypes';
import { CanvasToolbar, type CanvasToolbarItem } from './design/CanvasToolbar';
import { ZoomControl } from './design/ZoomControl';
import { MinimapLive } from './MinimapLive';

const FILL = { position: 'relative', width: '100%', height: '100%' } as const;
const ALERT = {
  position: 'absolute', top: 'var(--space-3)', left: 'var(--space-3)', zIndex: 5, display: 'flex', alignItems: 'center', gap: 'var(--space-2)',
} as const;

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

/**
 * canvas-app-view.html toolbar, in order. Select and Hand switch the drag mode; Fit fits the view. "Add node" and
 * Redo render as drawn and do nothing (U23: no engine undo, nodes are not added by hand). The glyphs of Select, Hand,
 * Add node and Fit have no SCREEN-MAP key (Q16): no glyph. Redo draws the refresh glyph, as the reference does.
 */
export const TOOLBAR_ITEMS: readonly CanvasToolbarItem[] = [
  { id: 'select', label: 'Select', icon: null, mode: true, keys: shortcutCaps('select') },
  { id: 'hand', label: 'Hand', icon: null, mode: true, keys: shortcutCaps('hand') },
  { id: 'add-node', label: 'Add node', icon: null },
  'sep',
  { id: 'fit', label: 'Fit to screen', icon: null, keys: shortcutCaps('fit') },
  { id: 'redo', label: 'Redo', icon: 'refresh' },
];

/** The toolbar and the zoom pill, floating over the pane (they need the React Flow instance, so they sit inside it). */
function CanvasControls({ tool, onTool }: { tool: DragTool; onTool(t: DragTool): void }) {
  const flow = useReactFlow();
  const zoom = useViewportStore((s) => s.transform[2]);
  // W3, C5: a second press of Generate videos pans to the existing node (no animation, C1) and selects it.
  useEffect(
    () =>
      registerNodeFocuser((id) => {
        const node = flow.getNode(id);
        if (node === undefined) return;
        flow.setNodes((all) => all.map((n) => (n.selected === (n.id === id) ? n : { ...n, selected: n.id === id })));
        const w = node.measured?.width ?? node.width ?? 0;
        const h = node.measured?.height ?? node.height ?? 0;
        void flow.setCenter(node.position.x + w / 2, node.position.y + h / 2, { zoom: flow.getZoom(), duration: 0 });
      }),
    [flow],
  );
  // C2: V select, H hand, ⇧1 fit. Not bound: ⌘K and N (no designed target).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTypingTarget(e.target)) return;
      const a = actionForKey(e);
      if (a === null) return;
      e.preventDefault();
      if (a === 'fit') void flow.fitView(FIT_VIEW_OPTIONS);
      else onTool(a);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flow, onTool]);
  return (
    <>
      <MinimapLive />
      <CanvasToolbar
        items={TOOLBAR_ITEMS}
        activeId={tool}
        onPress={(id) => {
          if (id === 'select' || id === 'hand') onTool(id);
          else if (id === 'fit') void flow.fitView(FIT_VIEW_OPTIONS);
        }}
      />
      <ZoomControl
        level={zoom}
        onZoomOut={() => void flow.zoomOut({ duration: 0 })}
        onZoomIn={() => void flow.zoomIn({ duration: 0 })}
        onReset={() => void flow.zoomTo(RESET_ZOOM, { duration: 0 })}
      />
    </>
  );
}

export function RootCanvas({ projectId }: { projectId: string }) {
  const stored = useKine((s) => s.entities['nodes']);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(toFlowNodes(stored ?? {}));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [tool, setTool] = useState<DragTool>('select');
  const moving = useMovingFlag<HTMLDivElement>();
  // C2: Space held pans with the left button, whatever the tool; released, the tool comes back.
  const [space, setSpace] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent): void => {
      if (e.code === 'Space' && !isTypingTarget(e.target)) setSpace(true);
    };
    const up = (e: KeyboardEvent): void => {
      if (e.code === 'Space') setSpace(false);
    };
    const off = (): void => setSpace(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', off);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', off);
    };
  }, []);
  useEffect(() => {
    setNodes((prev) => toFlowNodes(stored ?? {}, prev));
  }, [stored, setNodes]);
  // Pipeline edges (canvas-nodes.md); the same array while the edge set is unchanged.
  const edgesRef = useRef<Edge[]>([]);
  const storedScenes = useKine((s) => s.entities['scenes']);
  const edges = useMemo(() => (edgesRef.current = deriveEdges(stored ?? {}, edgesRef.current, storedScenes ?? {})), [stored, storedScenes]);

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

  // C10: on a focused node, Enter opens it and the arrow keys move focus along the edges. Captured, so React Flow's own
  // arrow-key nudge of a selected node never runs.
  const onNodeKeys = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const el = e.target as HTMLElement;
      if (!el.classList?.contains('react-flow__node')) return;
      if (e.key === 'Enter') {
        if (openFocusedNode(el)) e.preventDefault();
        return;
      }
      if (!isArrowKey(e.key) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      const list = latest.current.map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));
      const to = neighborNode(edgesRef.current, list, el.dataset['id'] ?? '', e.key);
      if (to === null) return;
      select({ kind: 'node', id: to });
      e.currentTarget.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(to)}"]`)?.focus();
    },
    [],
  );

  if (nodes.length === 0) {
    return (
      <div className="k-canvas" style={FILL}>
        {/* The old Network glyph has no SCREEN-MAP key (Q16): no glyph. */}
        <EmptyState icon={null} title="Nothing on the canvas yet" subtitle="Your project's nodes will appear here." />
      </div>
    );
  }
  return (
    <div ref={moving.ref} style={FILL} data-testid="root-canvas" onKeyDownCapture={onNodeKeys}>
      {saveError !== null ? (
        <div style={ALERT} role="alert">
          <Badge tone="danger">{`Couldn't save the position: ${saveError}`}</Badge>
        </div>
      ) : null}
      {/* CanvasSurface.md: the surface is k-canvas (canvas-bg + canvas-dot grid), not React Flow's <Background>. */}
      <ReactFlow
        className="k-canvas"
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleChanges}
        onMoveStart={moving.onMoveStart}
        onMoveEnd={moving.onMoveEnd}
        {...CANVAS_FLOW_PROPS}
        {...openingViewProps()}
        {...dragProps(space ? 'hand' : tool)}
      >
        <CanvasControls tool={tool} onTool={setTool} />
      </ReactFlow>
    </div>
  );
}
