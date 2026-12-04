// Shots node (canvas-nodes.md "Shots", W22): one per scene on the root canvas, the design's k-node--shots with a k-vstrip of
// the scene's video cards in script order (`order_key`) and a k-vlink between cards (chain glyph when chained). Each card is
// the app's GenerationCard (k-vcard). Header: scene number and name, shot count and duration, status. Footer: approved count.
// `data = { id }` only (13 §8). The card ids come from the project snapshot's `shotsCards` (S2-T04a) and from live
// `card.upserted` / `shot.upserted` patches; the shot, card, take and attempt rows come with the project snapshot (S2-T04d) and
// its live patches, so the node sends no query. C7: below 40% zoom the node renders its header only.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { quoteLabel } from '@kine/schema';
import type { KineClient } from '@kine/schema/client';
import type { Node, NodeProps } from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import { useEntity, useKine, type KineState } from '../store';
import { useLowDetail } from '../canvas/live/lod';
import { GenerationCard } from '../cards/GenerationCard';
import type { BadgeSpec } from '../canvas/design/Badge';
import { ShotsNodeView, type ShotsStripItem } from '../canvas/design/ShotsNodeView';
import { getKine } from '../kine';
import { stateBadge, stateFrame } from './script/stateBadge';
import { sortedScenes } from './ScenesNode';
import { Dialog } from '../sheets/Dialog';
import { blockedReason, useProjectNext } from '../scenes/blocked';
import { useProjectStages } from '../scenes/StageStrip';
import { IconButton } from '../ui';
import { useDismiss } from '../ui/useDismiss';
import { Icon } from '../shell/icons';
import { AddShotForm, useDefaultDurations } from './AddShotForm';

interface ShotRow {
  scene_id?: string;
  order_key?: string;
  folder_name?: string;
  prompt_override?: string | null;
  duration_sec?: number;
  chain_prev?: boolean;
  approved_at?: number | null;
}

interface CardRow {
  kind?: string;
  shot_id?: string | null;
  selected_take_id?: string | null;
  current_take_id?: string | null;
  take_count?: number;
}

interface TakeRow {
  kind?: string;
  status?: string;
}

export type ShotMove = 'left' | 'right';

/** `shot.reorder {id, after}` for a move among the strip's shot ids: left = behind the id two places back (`null` from the second place), right = behind the next; undefined at the ends. */
export function shotAfter(shotIds: readonly string[], id: string, dir: ShotMove): string | null | undefined {
  const at = shotIds.indexOf(id);
  if (at < 0) return undefined;
  if (dir === 'left') return at === 0 ? undefined : (shotIds[at - 2] ?? null);
  return shotIds[at + 1];
}

/** The engine refuses `shot.delete` (`locked`) for an approved shot or one with any take (A-V17-T18-2). */
export const canDeleteShot = (shot: Pick<ShotRow, 'approved_at'> | undefined, card: Pick<CardRow, 'take_count'> | undefined): boolean =>
  typeof shot?.approved_at !== 'number' && (card?.take_count ?? 0) === 0;

/** Manual shot commands of one Shots node (A-V17-T18-1/2): each press sends its command once; a refusal rejects with the engine's message. */
export function createShotEditing(client: Pick<KineClient, 'command'>, stream: `project:${string}`, sceneId: string | null, shotIds: () => readonly string[]) {
  return {
    add: async (prompt: string, durationSec: number): Promise<void> => {
      if (sceneId === null) return;
      await client.command('shot.create', { sceneId, prompt, durationSec }, stream);
    },
    move: async (id: string, dir: ShotMove): Promise<void> => {
      const after = shotAfter(shotIds(), id, dir);
      if (after !== undefined) await client.command('shot.reorder', { id, after }, stream);
    },
    remove: async (id: string): Promise<void> => {
      await client.command('shot.delete', { id }, stream);
    },
  };
}

export interface ShotMenuProps {
  first: boolean;
  last: boolean;
  deletable: boolean;
  onMove(dir: ShotMove): void;
  onDelete(): void;
  /** Start open / confirming (markup tests). */
  initialOpen?: boolean;
  initialConfirm?: boolean;
}

/** Card menu (A-V17-T18-2, the Sidebar `k-menu` pattern): Move left, Move right, Delete shot (asks first). Items the engine would refuse are left out. */
export function ShotMenu({ first, last, deletable, onMove, onDelete, initialOpen = false, initialConfirm = false }: ShotMenuProps) {
  const [open, setOpen] = useState(initialOpen);
  const [confirm, setConfirm] = useState(initialConfirm);
  const root = useRef<HTMLDivElement>(null);
  const close = (): void => {
    setOpen(false);
    setConfirm(false);
  };
  useDismiss(root, open, close);
  if (first && last && !deletable) return null;
  const item = (label: string, run: () => void) => (
    <button key={label} type="button" role="menuitem" className="k-menu__item" onClick={run}>
      <span>{label}</span>
    </button>
  );
  return (
    <div ref={root} className="nodrag" style={{ position: 'absolute', top: 4, right: 4, zIndex: 5 }} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <IconButton label="Shot actions" aria-haspopup="menu" aria-expanded={open} icon={<Icon name="sliders" size={16} />} onClick={() => (open ? close() : setOpen(true))} />
      {open ? (
        <div className="k-menu" role="menu" aria-label="Shot actions" style={{ position: 'absolute', top: '100%', right: 0, zIndex: 10 }}>
          {confirm ? (
            <div role="alertdialog" aria-label="Delete shot" className="body" style={{ padding: '6px 12px' }}>
              <div>Delete this shot?</div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button type="button" className="k-btn k-btn--secondary k-btn--sm" onClick={() => setConfirm(false)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="k-btn k-btn--primary k-btn--sm"
                  onClick={() => {
                    close();
                    onDelete();
                  }}
                >
                  Delete shot
                </button>
              </div>
            </div>
          ) : (
            <>
              {first ? null : item('Move left', () => (close(), onMove('left')))}
              {last ? null : item('Move right', () => (close(), onMove('right')))}
              {deletable ? item('Delete shot', () => setConfirm(true)) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** The "Needs review" node badge (V17-T13, the W16 label pattern). */
const NEEDS_REVIEW: BadgeSpec = { tone: 'warning', icon: null, label: 'Needs review' };

/** Shots of the node that Finalize approved would run: approved, with a ready draft as the selected take (A-8). */
export function finalizableCount(s: Pick<KineState, 'entities'>, key: string): number {
  let n = 0;
  for (const id of cardIdsOf(key)) {
    const card = s.entities['cards']?.[id] as CardRow | undefined;
    const shot = s.entities['shots']?.[card?.shot_id ?? ''] as ShotRow | undefined;
    if (typeof shot?.approved_at !== 'number') continue;
    const take = s.entities['takes']?.[card?.selected_take_id ?? card?.current_take_id ?? ''] as TakeRow | undefined;
    if (take?.kind === 'draft' && take.status === 'ready') n += 1;
  }
  return n;
}

/** Cards of the node with no take yet: what Generate drafts will draft. */
export function draftableCount(s: Pick<KineState, 'entities'>, key: string): number {
  return cardIdsOf(key).filter((id) => ((s.entities['cards']?.[id] as CardRow | undefined)?.take_count ?? 0) === 0).length;
}

export interface FooterDialog {
  kind: 'drafts' | 'finalize';
  text: string;
}

/**
 * The footer flow of one Shots node, no React: Generate drafts quotes first and sends only on `confirm`; Finalize approved
 * asks with fixed copy (no quote query, Q-V17-1); Write prompts sends at once. Each command goes out once per press.
 */
export function createShotsFooter(
  client: Pick<KineClient, 'query' | 'command'>,
  stream: `project:${string}`,
  shotsNodeId: string,
  sceneId: string | null,
  counts: () => { drafts: number; finalize: number },
  set: (patch: { dialog?: FooterDialog | null; promptsBusy?: boolean }) => void,
) {
  let dialog: FooterDialog | null = null;
  const show = (d: FooterDialog | null): void => {
    dialog = d;
    set({ dialog: d });
  };
  return {
    async askDrafts(): Promise<void> {
      const q = await client.query('shots.quote', { shotsNodeId }, stream);
      const n = counts().drafts;
      show({ kind: 'drafts', text: `This drafts ${n} ${n === 1 ? 'shot' : 'shots'} and spends ${quoteLabel(q)}.` });
    },
    askFinalize(): void {
      const n = counts().finalize;
      show({ kind: 'finalize', text: `Finalize ${n} approved ${n === 1 ? 'shot' : 'shots'}? This uses provider credits.` });
    },
    cancel: (): void => show(null),
    async confirm(): Promise<void> {
      const d = dialog;
      if (d === null) return;
      show(null);
      if (d.kind === 'drafts') await client.command('shots.generateDrafts', { shotsNodeId }, stream);
      else await client.command('shots.finalizeApproved', { shotsNodeId }, stream);
    },
    async writePrompts(): Promise<void> {
      if (sceneId === null) return;
      set({ promptsBusy: true });
      try {
        await client.command('shot.writePrompts', { sceneId }, stream);
      } finally {
        set({ promptsBusy: false });
      }
    },
  };
}

/** The Shots node of reference/canvas-full-pipeline.html once every shot is approved. */
const ALL_APPROVED: BadgeSpec = { tone: 'success', icon: 'check', label: 'All approved' };

type Entities = Record<string, unknown> | undefined;
const byScene = new WeakMap<object, WeakMap<object, Map<string, string[]>>>();
const EMPTY = {};

/** Live `shot_video` card ids per scene, by one index per (`cards`, `shots`) map pair: rebuilt only when either changes. */
function liveCardsByScene(cards: Entities, shots: Entities): Map<string, string[]> {
  const c = cards ?? EMPTY;
  const s = shots ?? EMPTY;
  let inner = byScene.get(c);
  if (inner === undefined) byScene.set(c, (inner = new WeakMap()));
  let index = inner.get(s);
  if (index === undefined) {
    index = new Map();
    for (const [id, card] of Object.entries(c) as [string, CardRow][]) {
      if (card.kind !== 'shot_video' || typeof card.shot_id !== 'string') continue;
      const scene = (s as Record<string, ShotRow>)[card.shot_id]?.scene_id;
      if (scene === undefined) continue;
      const list = index.get(scene) ?? [];
      list.push(id);
      index.set(scene, list);
    }
    inner.set(s, index);
  }
  return index;
}

/**
 * The card ids of one Shots node, joined with ",": the snapshot's `shotsCards` list, then live cards of the node's scene that
 * it does not hold yet. Once every card's shot row is known they are ordered by shot `order_key` (then shot id, card id), the
 * engine's order. A string, so an unrelated store update keeps the selected value.
 */
export function shotsCardKey(s: Pick<KineState, 'entities'>, shotsNodeId: string): string {
  const sceneId = (s.entities['nodes']?.[shotsNodeId] as { ref_id?: string | null } | undefined)?.ref_id ?? null;
  const seeded = (s.entities['shotsCards']?.[shotsNodeId] as readonly string[] | undefined) ?? [];
  const live = sceneId === null ? [] : (liveCardsByScene(s.entities['cards'], s.entities['shots']).get(sceneId) ?? []);
  const ids = [...seeded];
  const seen = new Set(ids);
  for (const id of live) if (!seen.has(id)) ids.push(id);
  const cards = s.entities['cards'] ?? {};
  const shots = s.entities['shots'] ?? {};
  const rows = ids.map((id) => {
    const shotId = (cards[id] as CardRow | undefined)?.shot_id ?? '';
    return { id, shotId, order: (shots[shotId] as ShotRow | undefined)?.order_key };
  });
  if (rows.every((r) => r.order !== undefined)) {
    rows.sort((a, b) => cmp(a.order!, b.order!) || cmp(a.shotId, b.shotId) || cmp(a.id, b.id));
  }
  return rows.map((r) => r.id).join(',');
}

/** The card ids of a `shotsCardKey` string ('' = none). */
const cardIdsOf = (key: string): string[] => (key === '' ? [] : key.split(','));

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** "1:32" from seconds. */
export function formatDuration(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Header, sub line, badge and footer summary of a Shots node (canvas-full-pipeline.html: "8 shots · 1:32", "8 of 8 approved"). */
export interface ShotsSummary {
  title: string;
  sub: string;
  summary: string;
  allApproved: boolean;
}

/** Reference copy of a Shots node while Claude splits the scene (canvas-full-pipeline.html, S03). */
export const SPLITTING_SUB = 'Splitting scene';
export const SPLITTING_SUMMARY = 'Claude is splitting the scene into shots';

export function selectShotsSummary(s: Pick<KineState, 'entities'>, shotsNodeId: string, key: string): ShotsSummary {
  const sceneId = (s.entities['nodes']?.[shotsNodeId] as { ref_id?: string | null } | undefined)?.ref_id ?? null;
  const scenes = sortedScenes(s.entities['scenes']);
  const index = scenes.findIndex((x) => x.id === sceneId);
  const slugline = index < 0 ? null : scenes[index]!.slugline;
  const name = slugline === null || slugline.trim() === '' ? 'Untitled scene' : slugline;
  const title = index < 0 ? name : `S${String(index + 1).padStart(2, '0')} · ${name}`;
  const ids = cardIdsOf(key);
  let seconds = 0;
  let approved = 0;
  for (const id of ids) {
    const shotId = (s.entities['cards']?.[id] as CardRow | undefined)?.shot_id ?? '';
    const shot = s.entities['shots']?.[shotId] as ShotRow | undefined;
    seconds += shot?.duration_sec ?? 0;
    if (typeof shot?.approved_at === 'number') approved += 1;
  }
  if ((s.entities['nodes']?.[shotsNodeId] as { state?: string } | undefined)?.state === 'preparing') {
    return { title, sub: SPLITTING_SUB, summary: SPLITTING_SUMMARY, allApproved: false };
  }
  return {
    title,
    sub: `${ids.length} ${ids.length === 1 ? 'shot' : 'shots'} · ${formatDuration(seconds)}`,
    summary: `${approved} of ${ids.length} approved`,
    allApproved: ids.length > 0 && approved === ids.length,
  };
}

/** One card of the strip: the shot's id row, prompt and duration around its GenerationCard. */
const ShotCard = memo(function ShotCard({ cardId, lod, first, last, onMove, onDelete }: { cardId: string; lod: boolean; first: boolean; last: boolean; onMove(shotId: string, dir: ShotMove): void; onDelete(shotId: string): void }) {
  const shotId = useEntity<CardRow, string>('cards', cardId, (c) => c?.shot_id ?? '');
  const folder = useEntity<ShotRow, string>('shots', shotId, (h) => h?.folder_name ?? 'Shot');
  const prompt = useEntity<ShotRow, string>('shots', shotId, (h) => h?.prompt_override ?? '');
  const duration = useEntity<ShotRow, number | undefined>('shots', shotId, (h) => h?.duration_sec);
  // W24, W27: a card selected on the canvas (store selection `card`) draws the selected ring.
  const canvasSelected = useKine((s) => s.ui.selection?.kind === 'card' && s.ui.selection.id === cardId);
  const deletable = useKine((s) => canDeleteShot(s.entities['shots']?.[shotId] as ShotRow | undefined, s.entities['cards']?.[cardId] as CardRow | undefined));
  const card = <GenerationCard cardId={cardId} shotId={folder} prompt={prompt} {...(duration === undefined ? {} : { durationSec: duration })} canvasSelected={canvasSelected} lod={lod} />;
  if (lod) return card;
  return (
    <div style={{ position: 'relative', flex: 'none' }}>
      {card}
      <ShotMenu first={first} last={last} deletable={deletable} onMove={(d) => onMove(shotId, d)} onDelete={() => onDelete(shotId)} />
    </div>
  );
});

type ShotsFlowNode = Node<{ id: string }>;

export default memo(function ShotsNode({ data, selected }: NodeProps<ShotsFlowNode>) {
  const id = data.id;
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const key = useKine((s) => shotsCardKey(s, id));
  const { title, sub, summary, allApproved } = useKine(useShallow((s: KineState) => selectShotsSummary(s, id, key)));
  const chainKey = useKine((s) =>
    cardIdsOf(key)
      .map((c) => {
        const shotId = (s.entities['cards']?.[c] as CardRow | undefined)?.shot_id ?? '';
        return (s.entities['shots']?.[shotId] as ShotRow | undefined)?.chain_prev === true ? '1' : '0';
      })
      .join(''),
  );
  const projectId = useKine((s) => s.ui.projectId);
  const lod = useLowDetail(); // a flow node always renders inside React Flow
  const sceneId = useKine((s) => (s.entities['nodes']?.[id] as { ref_id?: string | null } | undefined)?.ref_id ?? null);
  const version = useKine((s) => (projectId === null ? 0 : (s.streams[`project:${projectId}`] ?? 0)));
  const next = useProjectNext(version);
  const stages = useProjectStages(version);
  const drafts = useKine((s) => draftableCount(s, key));
  const finalize = useKine((s) => finalizableCount(s, key));
  const [footer, setFooter] = useState<{ dialog: FooterDialog | null; promptsBusy: boolean }>({ dialog: null, promptsBusy: false });
  const countsRef = useRef({ drafts, finalize });
  countsRef.current = { drafts, finalize };
  const flow = useRef<ReturnType<typeof createShotsFooter> | null>(null);
  useEffect(() => {
    flow.current = createShotsFooter(getKine(), `project:${projectId ?? ''}`, id, sceneId, () => countsRef.current, (p) => setFooter((f) => ({ ...f, ...p })));
  }, [projectId, id, sceneId]);
  const run = useCallback((f: (c: NonNullable<typeof flow.current>) => unknown) => {
    if (flow.current !== null) void Promise.resolve(f(flow.current)).catch(() => undefined);
  }, []);

  const ids = cardIdsOf(key);
  const shotIdsKey = useKine((s) => ids.map((c) => (s.entities['cards']?.[c] as CardRow | undefined)?.shot_id ?? '').join(','));
  const shotIdsRef = useRef<string[]>([]);
  shotIdsRef.current = shotIdsKey === '' ? [] : shotIdsKey.split(',');
  const editing = useMemo(() => createShotEditing(getKine(), `project:${projectId ?? ''}`, sceneId, () => shotIdsRef.current), [projectId, sceneId]);
  const [adding, setAdding] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const durations = useDefaultDurations();
  const edit = useCallback(
    (work: Promise<void>) => {
      setMenuError(null);
      work.catch((e: unknown) => setMenuError(e instanceof Error ? e.message : String(e)));
    },
    [],
  );
  const onMove = useCallback((shotId: string, dir: ShotMove) => edit(editing.move(shotId, dir)), [editing, edit]);
  const onDelete = useCallback((shotId: string) => edit(editing.remove(shotId)), [editing, edit]);
  const items: ShotsStripItem[] = ids.map((cardId, i) => ({
    key: cardId,
    chained: chainKey[i] === '1',
    card: <ShotCard cardId={cardId} lod={lod} first={i === 0} last={i === ids.length - 1} onMove={onMove} onDelete={onDelete} />,
  }));
  const frame = stateFrame(state);
  const ready = state === 'ready';
  const blockedBy = sceneId === null ? undefined : next.find((n) => n.command === 'shots.generateDrafts' && n.scope.id === sceneId)?.blockedBy;
  const draftsReason = blockedBy === undefined ? undefined : blockedReason(next, 'shots.generateDrafts', sceneId ?? '');
  const needsReview = stages.some((st) => st.stage === 'shot' && (st.counts.needs_review ?? 0) > 0);
  const stateB = stateBadge(state);
  const badge = allApproved ? ALL_APPROVED : needsReview && frame === undefined && state !== 'preparing' ? NEEDS_REVIEW : stateB;
  return (
    <div data-testid="shots-node" data-node-id={id}>
      <ShotsNodeView
        title={title}
        sub={sub}
        badge={badge}
        cards={[]}
        items={items}
        summary={summary}
        selected={selected === true}
        lod={lod}
        {...(ready
          ? {
              actions: { draftsDisabled: draftsReason !== undefined, finalizeDisabled: finalize === 0, finalizeVariant: finalize > 0 ? ('outline' as const) : ('secondary' as const) },
              ...(draftsReason === undefined ? {} : { draftsTitle: draftsReason }),
              onGenerateDrafts: () => run((c) => c.askDrafts()),
              onFinalize: () => run((c) => c.askFinalize()),
              onWritePrompts: () => run((c) => c.writePrompts()),
              writePromptsBusy: footer.promptsBusy,
              onAddShot: () => setAdding((a) => !a),
              ...(menuError === null ? {} : { error: menuError }),
              ...(adding
                ? {
                    addForm: (
                      <AddShotForm
                        durations={durations}
                        onAdd={async (prompt, durationSec) => {
                          await editing.add(prompt, durationSec);
                          setAdding(false);
                        }}
                        onCancel={() => setAdding(false)}
                      />
                    ),
                  }
                : {}),
            }
          : {})}
        {...(frame === undefined ? {} : { frame, onRetry: () => void getKine().command('node.retry', { id }, `project:${projectId ?? ''}`) })}
      />
      {footer.dialog !== null && (
        <Dialog title={footer.dialog.kind === 'drafts' ? 'Generate drafts?' : 'Finalize approved?'} onClose={() => run((c) => c.cancel())} width={460}>
          <p className="k-dialog__text">{footer.dialog.text}</p>
          <div className="k-dialog__actions">
            <button type="button" className="k-btn k-btn--secondary" onClick={() => run((c) => c.cancel())}>
              Cancel
            </button>
            <button type="button" className="k-btn k-btn--primary" onClick={() => run((c) => c.confirm())}>
              {footer.dialog.kind === 'drafts' ? 'Generate drafts' : 'Finalize approved'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
});
