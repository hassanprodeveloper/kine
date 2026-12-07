// V9-T06: one fix round per scene. `fixRoundBatch` reads only; `batchQuote` sums the per-item `take.reviseEstimate` figures.
// The round has no table: it lives in each new take's `review_json.fixRound`.
import { DEMO_CREDITS_UNIT, LADDER_RUNGS, type LadderRung, type Quote, type SceneFixRoundQuoteResult } from '@kine/schema';
import type { ProjectDb } from '../project/db';
import { ladderFor, ladderInput } from './ladder';
import { readReviewRecord } from './record';

type Sqlite = ProjectDb['sqlite'];
export type FixRoundBatch = Pick<SceneFixRoundQuoteResult, 'items' | 'needsYou' | 'openRound'>;

/** Usage keys that count as credits, in order (same as `take.reviseEstimate`). */
const CREDIT_KEYS = ['credits', 'total_tokens', 'generated_images'] as const;

/** What a revise of `takeId` costs: the source take's reported usage (DL-17); 0 when none is reported. */
export function reviseEstimateOf(sqlite: Sqlite, takeId: string): { credits: number; usd?: number } {
  const row = sqlite.prepare('SELECT usage_json FROM take WHERE id = ? AND deleted_at IS NULL').get(takeId) as { usage_json: string | null } | undefined;
  const usage = row?.usage_json == null ? {} : (JSON.parse(row.usage_json) as Record<string, unknown>);
  const key = CREDIT_KEYS.find((k) => typeof usage[k] === 'number');
  const usd = typeof usage['cost_usd'] === 'number' && usage['cost_usd'] >= 0 ? usage['cost_usd'] : undefined;
  return { credits: key === undefined ? 0 : (usage[key] as number), ...(usd !== undefined ? { usd } : {}) };
}

/** The take each shot card of the scene stands on: the selected take, else the current one. */
function sceneTakes(sqlite: Sqlite, sceneId: string): { takeId: string; shotId: string }[] {
  const rows = sqlite
    .prepare(
      `SELECT c.shot_id AS shotId, COALESCE(c.selected_take_id, c.current_take_id) AS takeId
       FROM card c JOIN shot sh ON sh.id = c.shot_id
       WHERE sh.scene_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL ORDER BY sh.order_key, sh.id`,
    )
    .all(sceneId) as { shotId: string; takeId: string | null }[];
  return rows.flatMap((r) => (r.takeId === null ? [] : [{ takeId: r.takeId, shotId: r.shotId }]));
}

/** The scene's round whose takes still wait for their re-check. */
function openRoundOf(sqlite: Sqlite, sceneId: string): FixRoundBatch['openRound'] {
  const rows = sqlite
    .prepare(
      `SELECT t.id FROM take t JOIN card c ON c.id = t.card_id JOIN shot sh ON sh.id = c.shot_id
       WHERE sh.scene_id = ? AND t.deleted_at IS NULL AND t.review_json IS NOT NULL ORDER BY t.number, t.id`,
    )
    .all(sceneId) as { id: string }[];
  let roundId: string | null = null;
  const takeIds: string[] = [];
  for (const r of rows) {
    const mark = readReviewRecord(sqlite, r.id).fixRound;
    if (mark?.recheck !== 'pending') continue;
    roundId ??= mark.roundId;
    if (mark.roundId === roundId) takeIds.push(r.id);
  }
  return roundId === null ? null : { roundId, takeIds };
}

export function fixRoundBatch(sqlite: Sqlite, sceneId: string): FixRoundBatch {
  const items: FixRoundBatch['items'] = [];
  const needsYou: FixRoundBatch['needsYou'] = [];
  for (const { takeId, shotId } of sceneTakes(sqlite, sceneId)) {
    if (readReviewRecord(sqlite, takeId).review === null) continue;
    const input = ladderInput(sqlite, takeId);
    if (input === null) continue;
    const ladder = ladderFor(input);
    if (ladder.recommended === null) continue;
    const rung: LadderRung = ladder.recommended;
    const action = ladder.rungs.find((r) => r.rung === rung)?.action;
    if (rung === LADDER_RUNGS[0] && action?.kind === 'command' && action.type === 'take.revise' && action.payload.issueIds.length > 0) {
      items.push({ takeId, shotId, issueIds: action.payload.issueIds });
    } else {
      needsYou.push({ takeId, shotId, rung });
    }
  }
  return { items, needsYou, openRound: openRoundOf(sqlite, sceneId) };
}

/** One quote for the batch: per-item estimates summed per unit. Mixed units make the total unknown (as `quoteFor` does). */
export function batchQuote(sqlite: Sqlite, items: FixRoundBatch['items']): Quote {
  const sums = new Map<string, number>();
  for (const it of items) {
    const e = reviseEstimateOf(sqlite, it.takeId);
    sums.set('credits', (sums.get('credits') ?? 0) + e.credits);
    if (e.usd !== undefined) sums.set('usd', (sums.get('usd') ?? 0) + e.usd);
  }
  const lines = [...sums].map(([unit, amount]) => ({ label: unit, amount, unit, confidence: 'estimate' as const }));
  if (lines.length === 0) return { amount: 0, unit: DEMO_CREDITS_UNIT, confidence: 'exact', items: [] };
  if (lines.length > 1) return { amount: null, unit: 'unknown', confidence: 'unknown', items: lines };
  return { amount: lines[0]!.amount, unit: lines[0]!.unit, confidence: 'estimate', items: lines };
}
