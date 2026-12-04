// Scenes node (13 §4, 04 §7; W16, R1): the design's k-node--scenes (R/canvas/design/ScenesNodeView.tsx) with one k-srow per
// scene (number, slugline, characters · location · duration, status from `scene.detail`), windowed for long lists (13 §8).
// A row press selects the scene and opens the scene panel in the right slot (R1). Footer: Add scene. The inline edit form,
// row tools, style-override editor and list approval left the node (U24, U25); the engine commands stay. Header only below
// 40% zoom (C7).
// The row button of an approved scene without a Shots node is "Generate videos" (W20).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { type Node, type NodeProps } from '@xyflow/react';
import { useLowDetail } from '../canvas/live/lod';
import type { SceneDetailResult } from '@kine/schema';
import { getKine } from '../kine';
import { select, useEntity, useKine } from '../store';
import { Button } from '../ui';
import { Badge, type BadgeSpec } from '../canvas/design/Badge';
import { NodeFrame } from '../canvas/design/NodeFrame';
import { SceneRow, ScenesNodeView as ScenesNodeDesign, type SceneRowSpec } from '../canvas/design/ScenesNodeView';
import { focusNode } from '../canvas/live/focus';
import { RowPort } from '../canvas/live/ports';
import { clock, generateVideosFlow, sceneNumber, storedShotsNodeId, useSceneDetail } from '../scenes/ScenePanelLive';
import { flatten, groupScenes, type SequenceInfo } from '../sequences/group';
import { ActHeading, HEADING_HEIGHT, SequenceHeading } from '../sequences/SequenceHeading';
import { IconButton } from '../ui';
import { useDismiss } from '../ui/useDismiss';
import { Icon } from '../shell/icons';
import { SequenceMenu, sequenceCommand, type SequenceAction } from '../sequences/SequenceMenu';
import { APPROVED_BADGE, stateBadge, stateFrame } from './script/stateBadge';

export interface SceneRowData {
  id: string;
  order_key: string;
  slugline: string | null;
  summary: string | null;
  est_duration_sec: number | null;
  shots_node_id: string | null;
  approved_at: number | null;
}

const blank = (s: string | null | undefined): boolean => s === null || s === undefined || s.trim() === '';

/**
 * The scenes of the store map in `order_key` order (bytewise, like the engine's TEXT sort). A scene built from
 * `scene.upserted` patches lacks the fields no patch has set yet: those read as NULL (02: null = missing).
 */
export function sortedScenes(entities: Record<string, unknown> | undefined): SceneRowData[] {
  return (Object.entries(entities ?? {}) as [string, Partial<SceneRowData>][])
    .filter(([, s]) => typeof s.order_key === 'string')
    .map(([id, s]) => ({
      id,
      order_key: s.order_key!,
      slugline: s.slugline ?? null,
      summary: s.summary ?? null,
      est_duration_sec: s.est_duration_sec ?? null,
      shots_node_id: s.shots_node_id ?? null,
      approved_at: s.approved_at ?? null,
    }))
    .sort((a, b) => (a.order_key < b.order_key ? -1 : a.order_key > b.order_key ? 1 : a.id < b.id ? -1 : 1));
}

const NOT_APPROVED: BadgeSpec = { tone: 'neutral', icon: 'clock', label: 'Not approved' };
const REOPENED: BadgeSpec = { tone: 'warning', icon: 'clock', label: 'Reopened' };
const APPROVED: BadgeSpec = { tone: 'success', icon: 'check', label: 'Approved' };
const IN_PROGRESS: BadgeSpec = { tone: 'brand', icon: 'loader', label: 'In progress' };
const ALL_APPROVED: BadgeSpec = { tone: 'success', icon: 'check', label: 'All approved' };

/**
 * The row status badge of S2-T09's row status (`scene.detail.status`, 04 §6). An approved scene without a Shots node shows the
 * row button instead of a badge (canvas-nodes.md). Before the detail arrives the badge follows `approved_at` alone.
 */
export function rowStatus(status: SceneDetailResult['status'] | null, scene: Pick<SceneRowData, 'approved_at' | 'shots_node_id'>, shotsNodeId: string | null): SceneRowSpec['status'] {
  const s = status ?? (scene.approved_at === null ? 'not_approved' : 'approved');
  if (s === 'not_approved') return NOT_APPROVED;
  if (s === 'reopened') return REOPENED;
  if (s === 'in_progress') return IN_PROGRESS;
  if (s === 'all_shots_approved') return ALL_APPROVED;
  return shotsNodeId === null ? 'generate' : APPROVED;
}

/** "3 characters · Ferry deck · 1:12" (a missing part is left out). */
export function rowMeta(d: SceneDetailResult | null, scene: Pick<SceneRowData, 'est_duration_sec'>): string {
  const parts: string[] = [];
  if (d !== null) parts.push(`${d.characterCount} ${d.characterCount === 1 ? 'character' : 'characters'}`);
  if (d?.location != null) parts.push(d.location.name);
  const sec = d === null ? scene.est_duration_sec : d.estDurationSec;
  if (sec !== null) parts.push(clock(sec));
  return parts.join(' · ');
}

export type RowMove = 'up' | 'down';

/** `scene.reorder {id, after}` for a move: up = behind the id two rows up (`null` from the second row), down = behind the next row; undefined at the ends. */
export function reorderAfter(scenes: readonly Pick<SceneRowData, 'id'>[], id: string, dir: RowMove): string | null | undefined {
  const at = scenes.findIndex((s) => s.id === id);
  if (at < 0) return undefined;
  if (dir === 'up') return at === 0 ? undefined : (scenes[at - 2]?.id ?? null);
  return scenes[at + 1]?.id;
}

/** The engine refuses `scene.delete` for an approved scene or one with a Shots node (`C/commands/scene/delete.ts`). */
export const canDeleteScene = (s: Pick<SceneRowData, 'approved_at' | 'shots_node_id'>): boolean => s.approved_at === null && s.shots_node_id === null;

/** The row menu's handlers over a command sender: Move sends `scene.reorder {id, after}` (nothing at the ends); Delete sends `scene.delete {id}` (the menu calls it only from its confirm button). */
export function rowHandlers(scenes: readonly Pick<SceneRowData, 'id'>[], send: (type: 'scene.reorder' | 'scene.delete', payload: { id: string; after?: string | null }) => void): { onMove(id: string, dir: RowMove): void; onDelete(id: string): void } {
  return {
    onMove(id, dir) {
      const after = reorderAfter(scenes, id, dir);
      if (after !== undefined) send('scene.reorder', { id, after });
    },
    onDelete: (id) => send('scene.delete', { id }),
  };
}

export interface RowMenuProps {
  scene: SceneRowData;
  first: boolean;
  last: boolean;
  onMove(id: string, dir: RowMove): void;
  onDelete(id: string): void;
  /** Start open / confirming (markup tests). */
  initialOpen?: boolean;
  initialConfirm?: boolean;
}

/** Row menu (A-V17-T17-2, the Sidebar `k-menu` pattern): Move up, Move down and Delete scene, which asks first. Items the engine would refuse are left out. */
export function RowMenu({ scene, first, last, onMove, onDelete, initialOpen = false, initialConfirm = false }: RowMenuProps) {
  const [open, setOpen] = useState(initialOpen);
  const [confirm, setConfirm] = useState(initialConfirm);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(root, open, () => {
    setOpen(false);
    setConfirm(false);
  });
  const close = (): void => {
    setOpen(false);
    setConfirm(false);
  };
  const item = (label: string, run: () => void) => (
    <button key={label} type="button" role="menuitem" className="k-menu__item" onClick={run}>
      <span>{label}</span>
    </button>
  );
  const deletable = canDeleteScene(scene);
  if ((first && last && !deletable) || (scene.approved_at !== null && !deletable)) return null;
  return (
    <div ref={root} className="nodrag" style={{ position: 'relative', display: 'inline-block' }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <IconButton label="Scene actions" aria-haspopup="menu" aria-expanded={open} icon={<Icon name="sliders" size={16} />} onClick={() => (open ? close() : setOpen(true))} />
      {open ? (
        <div className="k-menu" role="menu" aria-label="Scene actions" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 10 }}>
          {confirm ? (
            <div role="alertdialog" aria-label="Delete scene" className="body" style={{ padding: '6px 12px' }}>
              <div>Delete this scene?</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="k-btn k-btn--primary k-btn--sm"
                  onClick={() => {
                    close();
                    onDelete(scene.id);
                  }}
                >
                  Delete scene
                </button>
              </div>
            </div>
          ) : (
            <>
              {first || scene.approved_at !== null ? null : item('Move up', () => (close(), onMove(scene.id, 'up')))}
              {last || scene.approved_at !== null ? null : item('Move down', () => (close(), onMove(scene.id, 'down')))}
              {deletable ? item('Delete scene', () => setConfirm(true)) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** R1: selects the scene, which opens the scene panel in the right slot (`rightPanelFor`). */
export const openScene = (id: string): void => select({ kind: 'scene', id });

/** The reference row height (`.k-srow`, 52px): the window math of the virtualized list. */
const ROW_HEIGHT = 52;
/** The old node's list height (13 §8): longer lists scroll inside the node. */
const LIST_HEIGHT = 340;

interface RowsProps {
  /** The Scenes node's id: its rows' handles belong to it. */
  nodeId: string;
  scenes: readonly SceneRowData[];
  onRow(id: string): void;
  onGenerateVideos?(id: string): void;
  /** Sequences in `ord` order and each scene's sequence id; headings show from two sequences on (DL-106 (6)). */
  sequences?: readonly SequenceInfo[];
  sceneSequence?: Readonly<Record<string, string>>;
  onSequenceAction?(a: SequenceAction): void;
  onMove?(id: string, dir: RowMove): void;
  onDelete?(id: string): void;
}

function LiveRow({ nodeId, scene, index, count, onRow, onGenerateVideos, sequences, sceneSequence, onSequenceAction, onMove, onDelete }: { nodeId: string; scene: SceneRowData; index: number; count: number } & Omit<RowsProps, 'scenes'>) {
  const selected = useKine((s) => s.ui.selection?.kind === 'scene' && s.ui.selection.id === scene.id);
  const detail = useSceneDetail(scene.id);
  const shotsNodeId = detail === null ? scene.shots_node_id : detail.shotsNodeId;
  const spec: SceneRowSpec = {
    id: scene.id,
    no: sceneNumber(detail?.number ?? index + 1),
    title: blank(scene.slugline) ? 'Missing slugline' : scene.slugline!,
    meta: rowMeta(detail, scene),
    status: rowStatus(detail?.status ?? null, scene, shotsNodeId),
    port: shotsNodeId !== null,
    selected,
    ...(shotsNodeId !== null ? { handle: <RowPort nodeId={nodeId} sceneId={scene.id} /> } : {}),
    ...((onSequenceAction !== undefined && sequences !== undefined) || (onMove !== undefined && onDelete !== undefined)
      ? {
          action: (
            <>
              {onSequenceAction !== undefined && sequences !== undefined ? (
                <SequenceMenu
                  target={{ kind: 'scene', sceneId: scene.id, sequenceId: sceneSequence?.[scene.id] ?? '', sequences: sequences.map((q) => ({ id: q.id, title: q.title, actLabel: q.actLabel, summary: q.summary })) }}
                  onAction={onSequenceAction}
                />
              ) : null}
              {onMove !== undefined && onDelete !== undefined ? <RowMenu scene={scene} first={index === 0} last={index === count - 1} onMove={onMove} onDelete={onDelete} /> : null}
            </>
          ),
        }
      : {}),
  };
  return <SceneRow row={spec} onRow={onRow} {...(onGenerateVideos !== undefined ? { onGenerateVideos: onGenerateVideos } : {})} />;
}

/** The scene rows (with sequence heading rows from two sequences on) in a fixed-height scroller; only the window around the viewport is rendered. */
function VirtualRows({ nodeId, scenes, onRow, onGenerateVideos, sequences = [], sceneSequence = {}, onSequenceAction, onMove, onDelete }: RowsProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const items = useMemo(() => flatten(groupScenes(scenes.map((s) => ({ ...s, sequence_id: sceneSequence[s.id] ?? null })), sequences)), [scenes, sequences, sceneSequence]);
  const virtual = useVirtualizer({
    count: items.length,
    getScrollElement: () => scroller.current,
    estimateSize: (i) => (items[i]?.kind === 'scene' ? ROW_HEIGHT : HEADING_HEIGHT),
    overscan: 4,
    initialRect: { width: 0, height: LIST_HEIGHT },
    getItemKey: (i) => {
      const it = items[i];
      return it === undefined ? i : it.kind === 'scene' ? it.scene.id : it.kind === 'sequence' ? `seq:${it.sequence.id}` : `act:${i}`;
    },
  });
  const onAction = onSequenceAction ?? (() => undefined);
  return (
    <div ref={scroller} className="nodrag nowheel" data-testid="scenes-list" style={{ maxHeight: LIST_HEIGHT, overflowY: 'auto', overflowX: 'hidden' }} hidden={scenes.length === 0}>
      <div style={{ position: 'relative', width: '100%', height: virtual.getTotalSize() }}>
        {virtual.getVirtualItems().map((item) => {
          const it = items[item.index]!;
          return (
            <div
              key={item.key}
              data-index={item.index}
              data-testid={it.kind === 'scene' ? 'scene-row' : 'heading-row'}
              style={{ position: 'absolute', top: 0, left: 0, width: '100%', transform: `translateY(${item.start}px)` }}
            >
              {it.kind === 'act' ? <ActHeading label={it.label} /> : null}
              {it.kind === 'sequence' ? <SequenceHeading sequence={it.sequence} count={it.count} first={it.first} onAction={onAction} /> : null}
              {it.kind === 'scene' ? (
                <LiveRow nodeId={nodeId} scene={it.scene} index={it.index} count={scenes.length} {...(onMove !== undefined ? { onMove } : {})} {...(onDelete !== undefined ? { onDelete } : {})} onRow={onRow} sequences={sequences} sceneSequence={sceneSequence} {...(onSequenceAction !== undefined ? { onSequenceAction } : {})} {...(onGenerateVideos !== undefined ? { onGenerateVideos } : {})} />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface ScenesNodeViewProps {
  /** The node's id (its rows' port handles). */
  nodeId: string;
  state: string | undefined;
  stateReason: string | null | undefined;
  /** `state_reason.code` (e.g. `llm_signed_out`); picks the paused action. */
  stateReasonCode?: string | null | undefined;
  /** Opens the CLI sign-in (a paused node whose reason is `llm_signed_out`). */
  onSignIn?: () => void;
  approval: string | undefined;
  scenes: readonly SceneRowData[];
  /** Scenes approved (the footer's "3 of 6 approved", DL-91). */
  approvedCount: number;
  busy: boolean;
  error: string | null;
  /** React Flow selection: `k-node--selected`. */
  selected?: boolean;
  /** Below 40% zoom: the header only (C7). */
  lod?: boolean;
  /** R1: a row press selects the scene and opens its panel. */
  onRow(id: string): void;
  /** Creates the scene's shots node; the row button of an approved scene without one (until S2-T14). */
  onGenerateVideos?: (id: string) => void;
  onAdd(): void;
  onRetry(): void;
  /** Sequences in `ord` order, each scene's sequence id, and the menu's action (V5-T07). */
  sequences?: readonly SequenceInfo[];
  sceneSequence?: Readonly<Record<string, string>>;
  onSequenceAction?(a: SequenceAction): void;
  /** A-V17-T17-2: the row menu's Move up / Move down and Delete scene (after the confirm). */
  onMove?(id: string, dir: RowMove): void;
  onDelete?(id: string): void;
}

/** Presentation only; the container below owns the commands and the store. */
export function ScenesNodeView(p: ScenesNodeViewProps) {
  const working = p.state === 'preparing' || p.state === 'working';
  const failed = p.state === 'failed' || p.state === 'interrupted';
  const paused = p.state === 'paused';
  const signedOut = paused && p.stateReasonCode === 'llm_signed_out';
  const approved = p.approval === 'approved' || p.approval === 'locked';
  const canEdit = p.state === 'ready';
  const frame = stateFrame(p.state);
  const badge = approved ? APPROVED_BADGE : stateBadge(p.state);
  const view = { selected: p.selected ?? false, lod: p.lod ?? false };
  const n = p.scenes.length;

  if (canEdit) {
    return (
      <div data-testid="scenes-node">
        <ScenesNodeDesign
          {...view}
          badge={badge}
          rows={[]}
          summary={`${n} ${n === 1 ? 'scene' : 'scenes'} · ${p.approvedCount} of ${n} approved`}
          renderRows={() => <VirtualRows nodeId={p.nodeId} scenes={p.scenes} onRow={p.onRow} {...(p.sequences !== undefined ? { sequences: p.sequences } : {})} {...(p.sceneSequence !== undefined ? { sceneSequence: p.sceneSequence } : {})} {...(p.onSequenceAction !== undefined ? { onSequenceAction: p.onSequenceAction } : {})} {...(p.onMove !== undefined ? { onMove: p.onMove } : {})} {...(p.onDelete !== undefined ? { onDelete: p.onDelete } : {})} {...(p.onGenerateVideos !== undefined ? { onGenerateVideos: p.onGenerateVideos } : {})} />}
          onAddScene={p.onAdd}
        />
        {p.error !== null ? (
          <div role="alert">
            <Badge tone="danger" icon="alert" label={p.error} />
          </div>
        ) : null}
      </div>
    );
  }
  return (
    <div data-testid="scenes-node">
      <NodeFrame kind="scenes" ports={{ in: true }} icon="film" title="Scenes" badge={badge} {...(frame !== undefined ? { frame } : {})} {...view}>
        <div className="k-node__body">
          {working ? <div className="k-node__line">Extracting scenes from the script…</div> : null}
          {failed ? (
            <div role="alert" className="k-node__line">
              {p.state === 'interrupted' ? (p.stateReason?.startsWith('Interrupted') ? p.stateReason : `Interrupted: ${p.stateReason ?? 'work stopped'}`) : (p.stateReason ?? 'Failed')}
            </div>
          ) : null}
          {paused ? (
            <div role="alert" className="k-node__line">
              {signedOut ? 'Claude Code is signed out. Sign in, then retry.' : (p.stateReason ?? 'Paused')}
            </div>
          ) : null}
          {p.error !== null ? (
            <div role="alert">
              <Badge tone="danger" icon="alert" label={p.error} />
            </div>
          ) : null}
        </div>
        {paused ? (
          <div className="k-node__foot">
            <span className="k-node__sub">{`${n} scenes`}</span>
            <span className="k-spacer" />
            {signedOut && p.onSignIn !== undefined ? (
              <Button variant="secondary" className="k-btn--sm" onClick={p.onSignIn}>
                Sign in
              </Button>
            ) : null}
            <Button variant="primary" className="k-btn--sm" disabled={p.busy} onClick={p.onRetry}>
              Retry
            </Button>
          </div>
        ) : null}
        {failed ? (
          <div className="k-node__foot">
            <span className="k-node__sub">{`${n} scenes`}</span>
            <span className="k-spacer" />
            <Button variant="primary" className="k-btn--sm" disabled={p.busy} onClick={p.onRetry}>
              Retry
            </Button>
          </div>
        ) : null}
      </NodeFrame>
    </div>
  );
}

/** The sequences of the store map in `ord` order (a row built from patches reads missing fields as empty). */
export function sequenceInfos(entities: Record<string, unknown> | undefined): SequenceInfo[] {
  return (Object.entries(entities ?? {}) as [string, { ord?: number; title?: string; act_label?: string | null; summary?: string }][])
    .map(([id, q]) => ({ id, ord: q.ord ?? 0, title: q.title ?? '', actLabel: q.act_label ?? null, summary: q.summary ?? '' }))
    .sort((a, b) => a.ord - b.ord || (a.id < b.id ? -1 : 1));
}

/** Scene id -> sequence id from the scenes slice. */
export function sceneSequences(entities: Record<string, unknown> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, s] of Object.entries(entities ?? {}) as [string, { sequence_id?: string }][]) if (typeof s.sequence_id === 'string') out[id] = s.sequence_id;
  return out;
}

/** Scenes the user approved (`approved_at` set), for the footer "<a> of <n> approved" (DL-91). */
export function countApproved(scenes: readonly SceneRowData[]): number {
  return scenes.filter((s) => s.approved_at !== null).length;
}

type ScenesFlowNode = Node<{ id: string }>;

export default function ScenesNode({ data, selected }: NodeProps<ScenesFlowNode>) {
  const id = data.id;
  // C7: below 40% zoom the node is its header only.
  const lod = useLowDetail();
  const projectId = useKine((s) => s.ui.projectId);
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const stateReason = useEntity<{ state_reason?: { message?: string } | string | null }, string | null | undefined>('nodes', id, (n) => {
    const r = n?.state_reason;
    return typeof r === 'string' || r == null ? r : (r.message ?? null);
  });
  const stateReasonCode = useEntity<{ state_reason?: { code?: string } | string | null }, string | null | undefined>('nodes', id, (n) => {
    const r = n?.state_reason;
    return typeof r === 'object' && r !== null ? (r.code ?? null) : null;
  });
  const approval = useEntity<{ approval?: string }, string | undefined>('nodes', id, (n) => n?.approval);
  const entities = useKine((s) => s.entities['scenes']);
  const scenes = useMemo(() => sortedScenes(entities), [entities]);
  const approvedCount = useMemo(() => countApproved(scenes), [scenes]);
  const seqEntities = useKine((s) => s.entities['sequences']);
  const sequences = useMemo(() => sequenceInfos(seqEntities), [seqEntities]);
  const sceneSequence = useMemo(() => sceneSequences(entities), [entities]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => () => void (live.current = false), []);

  const stream = `project:${projectId ?? ''}` as const;
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (projectId === null) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      if (live.current) setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (live.current) setBusy(false);
    }
  };
  const command = getKine().command.bind(getKine());

  const rows = rowHandlers(scenes, (type, payload) => void run(async () => void (await (command as (t: string, p: unknown, s?: string) => Promise<unknown>)(type, payload, stream))));
  return (
    <ScenesNodeView
      nodeId={id}
      state={state}
      stateReason={stateReason}
      stateReasonCode={stateReasonCode}
      onSignIn={() => void run(async () => void (await command('llm.openLogin', {})))}
      approval={approval}
      scenes={scenes}
      approvedCount={approvedCount}
      busy={busy}
      error={error}
      selected={selected}
      lod={lod}
      onRow={openScene}
      // The scene's Shots node appears on the root canvas in Preparing (W20); a second press focuses it (the row button shows only without one).
      onGenerateVideos={(sceneId) =>
        void run(generateVideosFlow(sceneId, (id) => command('scene.generateVideos', { sceneId: id }, stream), () => storedShotsNodeId(sceneId), focusNode))
      }
      onAdd={() => void run(async () => void (await command('scene.create', {}, stream)))}
      onRetry={() => void run(async () => void (await command('node.retry', { id }, stream)))}
      onMove={rows.onMove}
      onDelete={rows.onDelete}
      sequences={sequences}
      sceneSequence={sceneSequence}
      onSequenceAction={(a) => {
        const c = sequenceCommand(a);
        void run(async () => void (await (command as (t: string, p: unknown, s?: string) => Promise<unknown>)(c.type, c.payload, stream)));
      }}
    />
  );
}
