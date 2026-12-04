// studio.retry (16 §8, H13, H14): Retry on a Studio history card. `retryStep` decides: an `unknown` submit gets the status check
// of `attempt.confirmUnknown {action: 'check'}` (never a blind resubmit; a still-unknown result leaves it unknown); a `failed`
// attempt gets attempt n+1 (`trigger: 'user'`) like `attempt.retry`; any other state has nothing to retry.
import { StudioRetryPayloadSchema, StudioRetryResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import type { AttemptState } from '../../domain/attempt';
import { retryStep } from '../../studio/submit';
import { insertAttempt } from '../../tracker/recover';
import { command as confirmUnknown } from '../attempt/confirm-unknown';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'studio.retry',
  payload: StudioRetryPayloadSchema,
  result: StudioRetryResultSchema,
  stream: 'project',
  async handle(ctx, payload) {
    const bad = (msg: string) => kineError('invalid_request', msg, { at: ctx.now });
    const project = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw bad('No film is open');
    const row = project.db.sqlite
      .prepare("SELECT a.id, a.state FROM attempt a JOIN take t ON t.id = a.take_id JOIN card c ON c.id = t.card_id WHERE t.id = ? AND c.kind = 'studio' ORDER BY a.number DESC LIMIT 1")
      .get(payload.takeId) as { id: string; state: AttemptState } | undefined;
    if (row === undefined) throw bad(`unknown studio take ${payload.takeId}`);
    const step = retryStep(row.state);
    if (step === 'none') throw bad('nothing to retry');
    if (step === 'check_status') {
      await confirmUnknown.handle(ctx, { attemptId: row.id, action: 'check' });
      return {};
    }
    insertAttempt(project, {
      takeId: payload.takeId,
      trigger: 'user',
      autoRetryCount: 0,
      nextRetryAt: null,
      now: ctx.now,
      emit: { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
    });
    return {};
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
