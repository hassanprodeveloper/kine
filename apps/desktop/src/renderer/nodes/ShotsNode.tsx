// Shots node (canvas-nodes.md "Shots", W22): one per scene on the root canvas, the design's k-node--shots with a k-vstrip of
// the scene's video cards in script order (`order_key`) and a k-vlink between cards (chain glyph when chained). Each card is
// the app's GenerationCard (k-vcard). Header: scene number and name, shot count and duration, status. Footer: approved count.
// `data = { id }` only (13 §8). The card ids come from the project snapshot's `shotsCards` (S2-T04a) and from live
// `card.upserted` / `shot.upserted` patches; the shot, card, take and attempt rows come with the project snapshot (S2-T04d) and
// its live patches, so the node sends no query. C7: below 40% zoom the node renders its header only.
import { memo } from 'react';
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
const ShotCard = memo(function ShotCard({ cardId, lod }: { cardId: string; lod: boolean }) {
  const shotId = useEntity<CardRow, string>('cards', cardId, (c) => c?.shot_id ?? '');
  const folder = useEntity<ShotRow, string>('shots', shotId, (h) => h?.folder_name ?? 'Shot');
  const prompt = useEntity<ShotRow, string>('shots', shotId, (h) => h?.prompt_override ?? '');
  const duration = useEntity<ShotRow, number | undefined>('shots', shotId, (h) => h?.duration_sec);
  // W24, W27: a card selected on the canvas (store selection `card`) draws the selected ring.
  const canvasSelected = useKine((s) => s.ui.selection?.kind === 'card' && s.ui.selection.id === cardId);
  return <GenerationCard cardId={cardId} shotId={folder} prompt={prompt} {...(duration === undefined ? {} : { durationSec: duration })} canvasSelected={canvasSelected} lod={lod} />;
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

  const ids = cardIdsOf(key);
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
        {...(frame === undefined ? {} : { frame, onRetry: () => void getKine().command('node.retry', { id }, `project:${projectId ?? ''}`) })}
      />
    </div>
  );
});
