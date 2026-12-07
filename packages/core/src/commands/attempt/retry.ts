// attempt.retry (03 §3, 04 §3): manual retry is unlimited and creates attempt n+1 on the same take (`asIs`). Only the take's
// latest attempt, and only when it ended `failed`, `lost` or `cancelled`; `ready` / in-flight attempts are never touched.
// `{changes}` (a new take with edits, 3.20) goes through `take.revise`'s function and returns the new take's first attempt.
import { AttemptRetryPayloadSchema, AttemptRetryResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { insertAttempt } from '../../tracker/recover';
import { defineCommand } from '../define';
import { reviseTake } from '../take/revise';

const RETRYABLE_STATES: ReadonlySet<string> = new Set(['failed', 'lost', 'cancelled']);

export const command = defineCommand({
  type: 'attempt.retry',
  payload: AttemptRetryPayloadSchema,
  result: AttemptRetryResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
    const project = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw bad('No film is open');
    if (payload.changes === undefined && payload.asIs !== true) throw bad('attempt.retry needs asIs: true');

    const row = project.db.sqlite
      .prepare('SELECT a.take_id, a.number, a.state, (SELECT MAX(number) FROM attempt WHERE take_id = a.take_id) AS latest FROM attempt a WHERE a.id = ?')
      .get(payload.attemptId) as { take_id: string; number: number; state: string; latest: number } | undefined;
    if (row === undefined) throw bad(`unknown attempt ${payload.attemptId}`);
    if (!RETRYABLE_STATES.has(row.state)) throw bad(`attempt ${payload.attemptId} is ${row.state}; only a failed, lost or cancelled attempt can be retried`);
    if (row.number !== row.latest) throw bad('only the latest attempt of a take can be retried');

    if (payload.changes !== undefined) {
      const { takeId } = await reviseTake(ctx, { fromTakeId: row.take_id, issueIds: [], withLessons: false, changes: payload.changes });
      const first = project.db.sqlite.prepare('SELECT id FROM attempt WHERE take_id = ? ORDER BY number LIMIT 1').get(takeId) as { id: string };
      return { attemptId: first.id, takeId };
    }
    const made = insertAttempt(project, {
      takeId: row.take_id,
      trigger: 'user',
      autoRetryCount: 0,
      nextRetryAt: null,
      now: ctx.now,
      emit: { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
    });
    return { attemptId: made.attemptId, takeId: row.take_id };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
