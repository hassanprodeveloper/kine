// transcribe.cancel (E8-T01c): aborts the running decode and worker request; the run's state becomes `cancelled`.
import { TranscribeCancelCommandPayloadSchema, TranscribeCancelCommandResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'transcribe.cancel',
  payload: TranscribeCancelCommandPayloadSchema,
  result: TranscribeCancelCommandResultSchema,
  stream: 'project',
  handle(ctx, { runId }) {
    return ctx.engine.get('transcribeRuns').forProject(openUnlockedProject(ctx)).cancel(runId);
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
