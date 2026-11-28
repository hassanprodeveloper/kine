// Shots node (canvas-nodes.md "Shots", W22): one per scene on the root canvas, the design's k-node--shots with a k-vstrip of
// the scene's video cards in script order (`order_key`) and a k-vlink between cards (chain glyph when chained). Each card is
// the app's GenerationCard (k-vcard). Header: scene number and name, shot count and duration, status. Footer: approved count.
// `data = { id }` only (13 §8). The card ids come from the project snapshot's `shotsCards` (S2-T04a) and from live
// `card.upserted` / `shot.upserted` patches; the scene's card, take and attempt rows load through `scene.snapshot` when the node
// mounts (the project snapshot carries sheet cards only). C7: below 40% zoom the node renders its header only.
import { memo, useEffect } from 'react';
import type { Node, NodeProps } from '@xyflow/react';
import { useShallow } from 'zustand/react/shallow';
import type { SceneSnapshotResult } from '@kine/schema';
import { getKine } from '../kine';
import { kineStore, useEntity, useKine, type KineState } from '../store';
import { GenerationCard, useLowZoom } from '../cards/GenerationCard';
import type { BadgeSpec } from '../canvas/design/Badge';
import { ShotsNodeView, type ShotsStripItem } from '../canvas/design/ShotsNodeView';
import { stateBadge, stateFrame } from './script/stateBadge';
import { sortedScenes } from './ScenesNode';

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

export function selectShotsSummary(s: Pick<KineState, 'entities'>, shotsNodeId: string, key: string): ShotsSummary {
  const sceneId = (s.entities['nodes']?.[shotsNodeId] as { ref_id?: string | null } | undefined)?.ref_id ?? null;
  const scenes = sortedScenes(s.entities['scenes']);
  const index = scenes.findIndex((x) => x.id === sceneId);
  const slugline = index < 0 ? null : scenes[index]!.slugline;
  const name = slugline === null || slugline.trim() === '' ? 'Untitled scene' : slugline;
  const title = index < 0 ? name : `S${String(index + 1).padStart(2, '0')} · ${name}`;
  const ids = key === '' ? [] : key.split(',');
  let seconds = 0;
  let approved = 0;
  for (const id of ids) {
    const shotId = (s.entities['cards']?.[id] as CardRow | undefined)?.shot_id ?? '';
    const shot = s.entities['shots']?.[shotId] as ShotRow | undefined;
    seconds += shot?.duration_sec ?? 0;
    if (typeof shot?.approved_at === 'number') approved += 1;
  }
  return {
    title,
    sub: `${ids.length} ${ids.length === 1 ? 'shot' : 'shots'} · ${formatDuration(seconds)}`,
    summary: `${approved} of ${ids.length} approved`,
    allApproved: ids.length > 0 && approved === ids.length,
  };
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
      shots: merge(s.entities['shots'], snap.shots),
      cards: merge(s.entities['cards'], snap.cards),
      takes: merge(s.entities['takes'], snap.takes),
      attempts: merge(s.entities['attempts'], snap.attempts),
    },
  }));
}

/** One card of the strip: the shot's id row, prompt and duration around its GenerationCard. */
const ShotCard = memo(function ShotCard({ cardId, lod }: { cardId: string; lod: boolean }) {
  const shotId = useEntity<CardRow, string>('cards', cardId, (c) => c?.shot_id ?? '');
  const folder = useEntity<ShotRow, string>('shots', shotId, (h) => h?.folder_name ?? 'Shot');
  const prompt = useEntity<ShotRow, string>('shots', shotId, (h) => h?.prompt_override ?? '');
  const duration = useEntity<ShotRow, number | undefined>('shots', shotId, (h) => h?.duration_sec);
  return <GenerationCard cardId={cardId} shotId={folder} prompt={prompt} {...(duration === undefined ? {} : { durationSec: duration })} lod={lod} />;
});

type ShotsFlowNode = Node<{ id: string }>;

export default memo(function ShotsNode({ data, selected }: NodeProps<ShotsFlowNode>) {
  const id = data.id;
  const projectId = useKine((s) => s.ui.projectId);
  const state = useEntity<{ state?: string }, string | undefined>('nodes', id, (n) => n?.state);
  const sceneId = useEntity<{ ref_id?: string | null }, string | null>('nodes', id, (n) => n?.ref_id ?? null);
  // A stream reset re-seeds the slices without the scene's card rows: the project row is new then, so load again.
  const projectRow = useKine((s) => s.entities['project']);
  const key = useKine((s) => shotsCardKey(s, id));
  const { title, sub, summary, allApproved } = useKine(useShallow((s: KineState) => selectShotsSummary(s, id, key)));
  const chainKey = useKine((s) =>
    (key === '' ? [] : key.split(','))
      .map((c) => {
        const shotId = (s.entities['cards']?.[c] as CardRow | undefined)?.shot_id ?? '';
        return (s.entities['shots']?.[shotId] as ShotRow | undefined)?.chain_prev === true ? '1' : '0';
      })
      .join(''),
  );
  const lod = useLowZoom(); // a flow node always renders inside React Flow

  useEffect(() => {
    if (projectId === null || sceneId === null) return;
    let live = true;
    getKine()
      .query('scene.snapshot', { sceneId }, `project:${projectId}`)
      .then((snap) => live && seedScene(snap))
      // No design for a load error: the strip keeps what the stream already holds and each card shows its own state.
      .catch(() => undefined);
    return () => void (live = false);
  }, [projectId, sceneId, projectRow]);

  const ids = key === '' ? [] : key.split(',');
  const items: ShotsStripItem[] = ids.map((cardId, i) => ({ key: cardId, chained: chainKey[i] === '1', card: <ShotCard cardId={cardId} lod={lod} /> }));
  const frame = stateFrame(state);
  return (
    <div data-testid="shots-node" data-node-id={id}>
      <ShotsNodeView
        title={title}
        sub={sub}
        badge={allApproved ? ALL_APPROVED : stateBadge(state)}
        cards={[]}
        items={items}
        summary={summary}
        selected={selected === true}
        lod={lod}
        {...(frame === undefined ? {} : { frame })}
      />
    </div>
  );
});
