// V9-T05: the retry ladder. `ladderFor` is pure; `ladderInput` only reads. It suggests commands the user confirms; it starts nothing and spends nothing.
import { LADDER_RUNGS, type Ladder, type LadderAction, type LadderFinding, type LadderRung } from '@kine/schema';
import type { ProjectDb } from '../project/db';
import { readPlanStage } from '../scene/plan';
import { defaultRungFor, labelFor } from './failure-catalog';
import { readReviewRecord } from './record';

type Sqlite = ProjectDb['sqlite'];

export interface LadderInput {
  takeId: string;
  cardId: string;
  shotId: string | null;
  sceneId: string | null;
  findings: LadderFinding[];
  lookIds: string[];
  planConfirmed: boolean;
  sceneApproved: boolean;
  tried: Record<LadderRung, boolean>;
}

export function ladderFor(input: LadderInput): Ladder {
  if (input.findings.length === 0) return { findings: [], recommended: null, rungs: [] };
  const issueIds = input.findings.flatMap((f) => (f.issueId === null ? [] : [f.issueId]));
  const actions: Record<LadderRung, LadderAction | null> = {
    prompt_edit:
      issueIds.length > 0
        ? { kind: 'command', type: 'take.revise', payload: { fromTakeId: input.takeId, issueIds } }
        : { kind: 'edit_prompt', cardId: input.cardId },
    reference_swap: input.shotId !== null && input.lookIds.length > 0 ? { kind: 'open_look', lookIds: input.lookIds } : null,
    model_change: input.shotId !== null ? { kind: 'command', type: 'shot.update', payload: { shotId: input.shotId }, needs: 'modelId' } : null,
    reopen_upstream:
      input.sceneId === null ? null
      : input.planConfirmed ? { kind: 'command', type: 'scene.reopenPlan', payload: { sceneId: input.sceneId } }
      : input.sceneApproved ? { kind: 'command', type: 'scene.reopen', payload: { sceneId: input.sceneId } }
      : null,
  };
  const rungs = LADDER_RUNGS.flatMap((rung) => {
    const action = actions[rung];
    return action === null ? [] : [{ rung, tried: input.tried[rung], action }];
  });
  const idx = (r: LadderRung): number => LADDER_RUNGS.indexOf(r);
  const lowestDefault = Math.min(...input.findings.map((f) => idx(defaultRungFor(f.key))));
  const firstUntried = rungs.find((r) => !r.tried);
  const target = Math.max(lowestDefault, firstUntried === undefined ? lowestDefault : idx(firstUntried.rung));
  const recommended = (rungs.find((r) => idx(r.rung) >= target) ?? rungs[rungs.length - 1])?.rung ?? null;
  return { findings: input.findings, recommended, rungs };
}

interface TakeRow { id: string; card_id: string; parent_take_id: string | null; model_id: string | null; request_json: string; created_at: number }

const promptOf = (json: string): string | null => {
  try {
    const p = (JSON.parse(json) as { prompt?: unknown }).prompt;
    return typeof p === 'string' ? p : null;
  } catch {
    return null;
  }
};
const isRevise = (json: string): boolean => {
  try {
    return (JSON.parse(json) as { revise?: unknown }).revise !== undefined;
  } catch {
    return false;
  }
};

/** Reads everything `ladderFor` needs; null when the take does not exist. */
export function ladderInput(sqlite: Sqlite, takeId: string): LadderInput | null {
  const get = (id: string): TakeRow | undefined =>
    sqlite.prepare('SELECT id, card_id, parent_take_id, model_id, request_json, created_at FROM take WHERE id = ? AND deleted_at IS NULL').get(id) as TakeRow | undefined;
  const take = get(takeId);
  if (take === undefined) return null;

  const chain: TakeRow[] = [];
  const seen = new Set<string>();
  for (let t: TakeRow | undefined = take; t !== undefined && !seen.has(t.id); t = t.parent_take_id === null ? undefined : get(t.parent_take_id)) {
    seen.add(t.id);
    chain.push(t);
  }
  const oldest = chain[chain.length - 1]!;
  let promptTried = false;
  let modelTried = false;
  chain.forEach((t, i) => {
    const parent = chain[i + 1];
    if (isRevise(t.request_json)) promptTried = true;
    if (parent !== undefined && promptOf(t.request_json) !== promptOf(parent.request_json)) promptTried = true;
    if (parent !== undefined && t.model_id !== parent.model_id) modelTried = true;
  });

  const rec = readReviewRecord(sqlite, takeId);
  const findings: LadderFinding[] = [];
  for (const id of rec.review?.issueIds ?? []) {
    const row = sqlite.prepare('SELECT category, severity FROM issue WHERE id = ? AND resolved_by_take_id IS NULL').get(id) as { category: string | null; severity: string | null } | undefined;
    if (row === undefined) continue;
    const key = row.category ?? 'prompt_ambiguity';
    findings.push({ source: 'review', key, label: labelFor(key), issueId: id, severity: (row.severity as 'low' | 'medium' | 'high' | null) ?? 'medium' });
  }
  for (const f of rec.qc?.findings ?? []) findings.push({ source: 'qc', key: f.check, label: labelFor(f.check), issueId: null, severity: f.severity });

  const card = sqlite.prepare('SELECT shot_id FROM card WHERE id = ?').get(take.card_id) as { shot_id: string | null } | undefined;
  const shotId = card?.shot_id ?? null;
  const shot = shotId === null ? undefined : (sqlite.prepare('SELECT scene_id FROM shot WHERE id = ?').get(shotId) as { scene_id: string } | undefined);
  const sceneId = shot?.scene_id ?? null;
  const looks = shotId === null ? [] : (sqlite.prepare('SELECT l.id AS id, l.locked_at AS locked_at FROM shot_look sl JOIN look l ON l.id = sl.look_id WHERE sl.shot_id = ? ORDER BY l.id').all(shotId) as { id: string; locked_at: number | null }[]);
  const sceneRow = sceneId === null ? undefined : (sqlite.prepare('SELECT approved_at FROM scene WHERE id = ?').get(sceneId) as { approved_at: number | null } | undefined);

  return {
    takeId,
    cardId: take.card_id,
    shotId,
    sceneId,
    findings,
    lookIds: looks.map((l) => l.id),
    planConfirmed: sceneId !== null && readPlanStage(sqlite, sceneId) === 'confirmed',
    sceneApproved: sceneRow?.approved_at != null,
    tried: {
      prompt_edit: promptTried,
      reference_swap: looks.some((l) => l.locked_at !== null && l.locked_at > oldest.created_at),
      model_change: modelTried,
      reopen_upstream: false,
    },
  };
}
