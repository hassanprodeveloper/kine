// transcribe.run (E8-T01c, A-E8-3): starts a session-only local transcription of source assets; returns at once with the run id.
import { TranscribeRunCommandPayloadSchema, TranscribeRunCommandResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'transcribe.run',
  payload: TranscribeRunCommandPayloadSchema,
  result: TranscribeRunCommandResultSchema,
  stream: 'project',
  handle(ctx, { assetIds, modelId, language }) {
    const open = openUnlockedProject(ctx);
    const runs = ctx.engine.get('transcribeRuns');
    const runner = runs.forProject(open);
    if (runs.busy() && !runner.isActive()) throw kineError('invalid_request', 'busy: a transcription is already running', { at: ctx.now });
    return runner.start({ assetIds, modelId, language });
  },
});

// Not reversible in the undo sense: nothing is written to the film (A-E8-3). No spend, no approval.
export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
