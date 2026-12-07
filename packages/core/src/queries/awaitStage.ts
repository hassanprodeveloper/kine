// await.stage (V2-T08, ST-08): long-poll on the stage ledger. Stateless: every check reads `stage_record`, so a restarted engine
// answers the same. Checks run on a bounded interval (not a busy loop) and stop at the timeout.
import type * as z from 'zod';
import { AwaitStagePayloadSchema, AwaitStageResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

type Result = z.output<typeof AwaitStageResultSchema>;

export const AWAIT_STAGE_CHECK_MS = 200;

export const query = defineQuery({
  type: 'await.stage',
  payload: AwaitStagePayloadSchema,
  result: AwaitStageResultSchema,
  stream: 'project',
  async handle(ctx, p): Promise<Result> {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const stmt = open.db.sqlite.prepare('SELECT status FROM stage_record WHERE subject_type = ? AND subject_id = ? AND stage = ?');
    const read = (): Result['status'] => ((stmt.get(p.subject.type, p.subject.id, p.stage) as { status: Result['status'] } | undefined)?.status ?? 'not_started');
    const done = (s: Result['status']): boolean => (p.until ? (p.until as string[]).includes(s) : s !== 'generating' && s !== 'not_started');
    const deadline = Date.now() + p.timeoutMs;
    for (;;) {
      const status = read();
      if (done(status)) return { status };
      const left = deadline - Date.now();
      if (left <= 0) return { status: 'timeout' };
      await new Promise((r) => setTimeout(r, Math.min(AWAIT_STAGE_CHECK_MS, left)));
    }
  },
});
