// project.stages (V2-T05, ST-05): the four workflow stages with a status and per-status counts, read from the stage ledger.
import type * as z from 'zod';
import { ProjectStagesResultSchema, STAGE_STATUSES, type StageStatus } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';
import { ProjectStagesPayloadSchema } from '@kine/schema';

type Item = z.output<typeof ProjectStagesResultSchema>['stages'][number];

/** Fixed workflow order (04 §"Dependency map"). */
export const STAGE_ORDER = [
  { stage: 'script', scope: 'project' },
  { stage: 'scenes', scope: 'project' },
  { stage: 'scene', scope: 'scene' },
  { stage: 'shot', scope: 'shot' },
] as const;

/** Most urgent first: what the human has to look at before anything else. */
const URGENCY: StageStatus[] = ['failed', 'generating', 'needs_review', 'awaiting_confirmation', 'draft'];

export function readStageItems(sqlite: import('better-sqlite3').Database): Item[] {
  const rows = sqlite.prepare('SELECT stage, status, COUNT(*) AS n FROM stage_record GROUP BY stage, status').all() as { stage: string; status: StageStatus; n: number }[];
  return STAGE_ORDER.map(({ stage, scope }) => {
    const counts: Record<string, number> = {};
    for (const s of STAGE_STATUSES) {
      const n = rows.find((r) => r.stage === stage && r.status === s)?.n ?? 0;
      if (n > 0) counts[s] = n;
    }
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    const urgent = URGENCY.find((s) => (counts[s] ?? 0) > 0);
    const status: Item['status'] = total === 0 ? 'not_started' : (urgent ?? ((counts.confirmed ?? 0) > 0 ? 'confirmed' : 'skipped'));
    return { stage, scope, status, total, counts };
  });
}

export const query = defineQuery({
  type: 'project.stages',
  payload: ProjectStagesPayloadSchema,
  result: ProjectStagesResultSchema,
  stream: 'project',
  handle(ctx): z.output<typeof ProjectStagesResultSchema> {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return { stages: readStageItems(open.db.sqlite) };
  },
});
