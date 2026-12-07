// Root canvas (13 §3, §8): renders the root nodes the store holds; nothing here knows which types exist (Q-1-48).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { ReactFlow, useNodesState, useReactFlow, useViewportStore, type Edge, type Node, type NodeChangeset } from '@xyflow/react';
import '@xyflow/react/dist/base.css';
import { getKine } from '../kine';
import { kineStore, select, useKine } from '../store';
import { Badge, EmptyState } from '../ui';
import { Keyboard, Menu, MenuItem, Popover, Text } from '../ui/kit';
import { deriveEdges, edgeTypes } from './live/edges';
import { CANVAS_FLOW_PROPS, FIT_VIEW_OPTIONS, MAX_ZOOM, RESET_ZOOM, openingViewProps } from './live/flow';
import { registerNodeFocuser } from './live/focus';
import { isArrowKey, neighborNode, openFocusedNode } from './live/node-focus';
import { actionForKey, isTypingTarget, shortcutCaps } from './live/keys';
import { useMovingFlag } from './live/moving';
import { ARRANGING_CLASS, createPlaceTracker, runArrange, sizeOf, sizedNodes } from './live/arrange';
import { tidyNodes, tidyViewport } from './live/tidy-viewport';
import { nodeTypes } from './nodeTypes';
import { CanvasToolbar, type CanvasToolbarItem } from './design/CanvasToolbar';
import { ZoomControl } from './design/ZoomControl';
import { MinimapLive } from './MinimapLive';
import { isFilmSettingsNode, withFilmSettings } from './live/film-settings';

/** PL-38 / Q-V13-5: Backspace and Delete remove nothing; no node delete command exists and C10's confirmation is not drawn. */
export const CANVAS_DELETE_KEY_CODE = null;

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
    /** Drops a node's waiting commit (a drag stop sends `node.place` instead). */
    cancel(id: string): void {
      const p = pending.get(id);
      if (!p) return;
      timers.clearTimeout(p.handle);
      pending.delete(id);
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

/** ⌘/Ctrl+Z and ⇧⌘/Ctrl+Shift+Z (04 §9): the engine owns the stacks; an empty stack answers `applied: null`, so the key is a no-op then. */
export function sendHistory(send: (type: 'undo' | 'redo', payload: { projectId: string }, stream: `project:${string}`) => Promise<unknown>, projectId: string, action: 'undo' | 'redo'): Promise<unknown> {
  return send(action, { projectId }, `project:${projectId}`);
}

/**
 * canvas-app-view.html toolbar, in order (DL-72: no Select or Hand); Fit fits the view. Undo and Redo follow Tidy up (DL-90 amended, A-V17-5; the keys work too, 04 §9); DL-77: no Add node.
 * The glyph of DL-79: Fit draws `fit`, Tidy up `tidy`.
 * DL-74: Tidy up sits after Fit, with a ⇧T tooltip; Undo and Redo are disabled from `history.state` flags.
 */
export const TOOLBAR_ITEMS: readonly CanvasToolbarItem[] = [
  { id: 'fit', label: 'Fit to screen', icon: 'fit', keys: shortcutCaps('fit') },
  { id: 'tidy', label: 'Tidy up', icon: 'tidy', keys: shortcutCaps('tidy') },
  { id: 'undo', label: 'Undo', icon: 'undo', keys: shortcutCaps('undo') },
  { id: 'redo', label: 'Redo', icon: 'redo', keys: shortcutCaps('redo') },
];

export interface HistoryFlags {
  canUndo: boolean;
  canRedo: boolean;
}

/** The toolbar items with Undo and Redo disabled from the stack flags. */
export const toolbarItems = (flags: HistoryFlags): readonly CanvasToolbarItem[] =>
  TOOLBAR_ITEMS.map((t) => (t === 'sep' ? t : t.id === 'undo' ? { ...t, disabled: !flags.canUndo } : t.id === 'redo' ? { ...t, disabled: !flags.canRedo } : t));

/** A toolbar press of Undo or Redo: one `undo`/`redo` command; its result carries the new flags. */
export async function pressHistory(send: Parameters<typeof sendHistory>[0], projectId: string, action: 'undo' | 'redo', onFlags: (f: HistoryFlags) => void): Promise<void> {
  const r = (await sendHistory(send, projectId, action)) as Partial<HistoryFlags> | undefined;
  if (r !== undefined && typeof r.canUndo === 'boolean' && typeof r.canRedo === 'boolean') onFlags({ canUndo: r.canUndo, canRedo: r.canRedo });
}

/** A node's rect from its position and measured size, or null while it is not measured. */
function rectOf(n: Pick<Node, 'id' | 'position' | 'measured' | 'width' | 'height'>) {
  const s = sizeOf(n);
  return s === null ? null : { id: n.id, x: n.position.x, y: n.position.y, w: s.w, h: s.h };
}

/**
 * DL-74 (3), PL-45: a node that grew (a later measure larger than the one before) and now overlaps a neighbour.
 * Returns the overlapped neighbours' ids; the caller sends `node.place` for each, and core moves it to the nearest free spot.
 * A first measure is never growth (the place tracker handles new nodes).
 */
export function createGrowthTracker() {
  const sizes = new Map<string, { w: number; h: number }>();
  return {
    observe(nodes: readonly Node[]): string[] {
      const rects = nodes.flatMap((n) => rectOf(n) ?? []);
      const out = new Set<string>();
      for (const r of rects) {
        const prev = sizes.get(r.id);
        sizes.set(r.id, { w: r.w, h: r.h });
        if (prev === undefined || (r.w <= prev.w && r.h <= prev.h)) continue;
        for (const o of rects) {
          if (o.id === r.id) continue;
          if (r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h) out.add(o.id);
        }
      }
      return [...out];
    },
  };
}

/** The canvas context menu (PL-42): one entry, the same action as the toolbar button and ⇧T. A kit Menu in a kit Popover anchored at the pointer (no drawn reference, A-10). */
export function PaneMenuView({ x, y, onTidy, onClose }: { x: number; y: number; onTidy(): void; onClose(): void }) {
  const anchor = useRef<HTMLDivElement>(null);
  return (
    <>
      <div ref={anchor} aria-hidden="true" style={{ position: 'fixed', left: x, top: y, width: 0, height: 0, pointerEvents: 'none' }} />
      <Popover triggerRef={anchor} placement="bottom start" isOpen hideArrow onOpenChange={(open) => (open ? undefined : onClose())}>
        <Menu aria-label="Canvas menu" data-testid="pane-menu" autoFocus="first" onAction={() => { onClose(); onTidy(); }}>
          <MenuItem id="tidy" textValue="Tidy up">
            <Text slot="label">Tidy up</Text>
            <Keyboard>{shortcutCaps('tidy').join('')}</Keyboard>
          </MenuItem>
        </Menu>
      </Popover>
    </>
  );
}

/** Closes on Escape and an outside press through the kit Popover (V13-T12), not on mouse-leave or blur. */
export const PaneMenu = PaneMenuView;

/** Shift+F10 or the ContextMenu key (C2): where the menu opens for a key press, the focused node's top-left else the pane's centre. */
export function isMenuKey(e: Pick<KeyboardEvent, 'key' | 'shiftKey' | 'ctrlKey' | 'metaKey' | 'altKey'>): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10');
}

/** The toolbar and the zoom pill, floating over the pane (they need the React Flow instance, so they sit inside it). */
function CanvasControls({ projectId, setArranging, menu, closeMenu }: { projectId: string; setArranging(on: boolean): void; menu: { x: number; y: number } | null; closeMenu(): void }) {
  const flow = useReactFlow();
  // DL-74: Tidy up. One `canvas.arrange` with every measured node and the edges; the engine moves the nodes.
  const tidy = useCallback(() => {
    const real = (): Node[] => flow.getNodes().filter((n) => !isFilmSettingsNode(n.id));
    const before = new Map(real().map((n) => [n.id, sizeOf(n)]));
    // A-U5-T06-2: a node picked on the canvas is selected in React Flow, not in the store; it wins over the store's selection.
    const picked = flow.getNodes().find((n) => n.selected === true)?.id;
    void runArrange({
      nodes: real(),
      edges: flow.getEdges(),
      send: (payload) => getKine().command('canvas.arrange', payload, `project:${projectId}`),
      setArranging,
      // DL-92: centre on the selection (or the first pipeline node) at >= 70 % zoom, after the moved positions reach the store.
      focus: (o) =>
        requestAnimationFrame(() => {
          const st = kineStore.getState();
          const stored = (st.entities['nodes'] ?? {}) as Record<string, { type: string; x: number; y: number; canvas?: string }>;
          const sizes = new Map(real().map((n) => [n.id, sizeOf(n)]));
          const nodes = tidyNodes(stored, sizes, before);
          const cards = (st.entities['cards'] ?? {}) as Record<string, { node_id?: string | null }>;
          const t = tidyViewport({
            selection: picked === undefined ? st.ui.selection : { kind: 'node', id: picked },
            nodes,
            zoom: flow.getZoom(),
            maxZoom: MAX_ZOOM,
            cardNodeId: (id) => cards[id]?.node_id ?? undefined,
          });
          if (t === null) return;
          const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          void flow.setCenter(t.x, t.y, { zoom: t.zoom, duration: reduced ? 0 : o.duration });
        }),
    }).catch(() => undefined);
  }, [flow, setArranging, projectId]);
  // A-V17-5: the flags come from `history.state` on mount, after every undo/redo result and after each project frame (the stream seq moves once per frame).
  const [flags, setFlags] = useState<HistoryFlags>({ canUndo: false, canRedo: false });
  const seq = useKine((st) => st.streams[`project:${projectId}`]);
  useEffect(() => {
    let live = true;
    void (getKine().query('history.state', { projectId }, `project:${projectId}`) as Promise<HistoryFlags>).then((f) => live && setFlags({ canUndo: f.canUndo, canRedo: f.canRedo }), () => undefined);
    return () => {
      live = false;
    };
  }, [projectId, seq]);
  const send = useCallback((t: 'undo' | 'redo', p: { projectId: string }, st: `project:${string}`) => getKine().command(t, p, st), []);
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
  // C2 (DL-72): ⇧1 fit. Not bound: ⌘K and N (no designed target).
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTypingTarget(e.target)) return;
      const a = actionForKey(e);
      if (a === null) return;
      e.preventDefault();
      if (a === 'fit') void flow.fitView(FIT_VIEW_OPTIONS);
      if (a === 'tidy') tidy();
      if (a === 'undo' || a === 'redo') void pressHistory(send, projectId, a, setFlags).catch(() => undefined);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flow, tidy, projectId, send]);
  return (
    <>
      <MinimapLive />
      <CanvasToolbar
        items={toolbarItems(flags)}
        onPress={(id) => {
          if (id === 'fit') void flow.fitView(FIT_VIEW_OPTIONS);
          if (id === 'tidy') tidy();
          if (id === 'undo' || id === 'redo') void pressHistory(send, projectId, id, setFlags).catch(() => undefined);
        }}
      />
      {menu !== null ? <PaneMenu x={menu.x} y={menu.y} onTidy={tidy} onClose={closeMenu} /> : null}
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
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(withFilmSettings(toFlowNodes(stored ?? {})));
  const [saveError, setSaveError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const onPaneContextMenu = useCallback((e: ReactMouseEvent | MouseEvent) => {
    e.preventDefault();
    setMenu({ x: e.clientX, y: e.clientY });
  }, []);
  const moving = useMovingFlag<HTMLDivElement>();
  // DL-74: the class sits on the wrapper; the CSS reaches the nodes below it.
  const setArranging = useCallback((on: boolean) => moving.ref.current?.classList.toggle(ARRANGING_CLASS, on), [moving.ref]);
  useEffect(() => {
    setNodes((prev) => withFilmSettings(toFlowNodes(stored ?? {}, prev), prev));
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
          setNodes((prev) => withFilmSettings(toFlowNodes(kineStore.getState().entities['nodes'] ?? {}, prev), prev));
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
        if (isFilmSettingsNode(c.id)) continue;
        if (c.dragging === true && c.position) committer.schedule(c.id, c.position.x, c.position.y);
        //         // DL-74: `onNodeDragStop` sends `node.place` for it, so nothing is scheduled here.
      }
    },
    [onNodesChange, committer],
  );

  // DL-74: a drag stop places the node at once (nearest free spot), replacing the debounced `node.update`; a node that
  // arrived after the snapshot is placed when it first measures. Nothing is sent on open.
  const sendPlace = useCallback(
    (id: string, x: number, y: number) => {
      if (isFilmSettingsNode(id)) return;
      committer.cancel(id);
      void getKine()
        .command('node.place', { id, x, y, nodes: sizedNodes(latest.current.filter((n) => !isFilmSettingsNode(n.id))) }, `project:${projectId}`)
        .then(() => setSaveError(null))
        .catch((err: unknown) => {
          setNodes((prev) => withFilmSettings(toFlowNodes(kineStore.getState().entities['nodes'] ?? {}, prev), prev));
          setSaveError(err instanceof Error ? err.message : String(err));
        });
    },
    [committer, projectId, setNodes],
  );
  const onNodeDragStop = useCallback((_e: unknown, node: Node) => (isFilmSettingsNode(node.id) ? undefined : sendPlace(node.id, node.position.x, node.position.y)), [sendPlace]);
  const tracker = useRef(createPlaceTracker());
  useEffect(() => {
    for (const id of tracker.current.observe(nodes.filter((n) => !isFilmSettingsNode(n.id)))) {
      const n = nodes.find((x) => x.id === id);
      if (n) sendPlace(id, n.position.x, n.position.y);
    }
  }, [nodes, sendPlace]);
  // DL-74 (3): a node that grew onto a neighbour pushes the neighbour to the nearest free spot (the same `node.place` rule).
  const growth = useRef(createGrowthTracker());
  useEffect(() => {
    for (const id of growth.current.observe(nodes.filter((n) => !isFilmSettingsNode(n.id)))) {
      const n = nodes.find((x) => x.id === id);
      if (n) sendPlace(id, n.position.x, n.position.y);
    }
  }, [nodes, sendPlace]);

  // C10: on a focused node, Enter opens it and the arrow keys move focus along the edges. Captured, so React Flow's own
  // arrow-key nudge of a selected node never runs.
  const onNodeKeys = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      const el = e.target as HTMLElement;
      if (isMenuKey(e.nativeEvent) && !isTypingTarget(e.target)) {
        // C2: the same menu from the keyboard, at the focused node's top-left, else the pane's centre.
        const node = el.closest?.('.react-flow__node') ?? null;
        const r = (node ?? e.currentTarget).getBoundingClientRect();
        e.preventDefault();
        setMenu(node === null ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: r.left, y: r.top });
        return;
      }
      if (!el.classList?.contains('react-flow__node')) return;
      if (e.key === 'Enter') {
        if (openFocusedNode(el)) e.preventDefault();
        return;
      }
      if (!isArrowKey(e.key) || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      const list = latest.current.filter((n) => !isFilmSettingsNode(n.id)).map((n) => ({ id: n.id, x: n.position.x, y: n.position.y }));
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
        <EmptyState icon={null} title="Nothing on the canvas yet" subtitle="Your film's nodes will appear here." />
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
        deleteKeyCode={CANVAS_DELETE_KEY_CODE}
        edgeTypes={edgeTypes}
        onNodesChange={handleChanges}
        onNodeDragStop={onNodeDragStop}
        onPaneContextMenu={onPaneContextMenu}
        onPaneClick={closeMenu}
        onMoveStart={moving.onMoveStart}
        onMoveEnd={moving.onMoveEnd}
        {...CANVAS_FLOW_PROPS}
        {...openingViewProps()}
      >
        <CanvasControls projectId={projectId} setArranging={setArranging} menu={menu} closeMenu={closeMenu} />
      </ReactFlow>
    </div>
  );
}
