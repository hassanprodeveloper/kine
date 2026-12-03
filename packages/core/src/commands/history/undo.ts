// undo (03 §3 `history`, 04 §9): replays the newest recorded inverse of this project session.
import { HistoryPayloadSchema, HistoryResultSchema } from '@kine/schema';
import { stepHistory } from '../../history/stack';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'undo',
  payload: HistoryPayloadSchema,
  result: HistoryResultSchema,
  stream: 'project',
  handle(ctx, { projectId }) {
    if (projectId !== ctx.projectId) throw kineError('invalid_request', 'projectId does not match the stream', { at: ctx.now });
    return stepHistory(ctx, openUnlockedProject(ctx), 'undo');
  },
});

// Not itself undoable; it only replays commands that are.
export const meta = { riskClass: 'safe', requiresApproval: false, reversible: false, spend: 'none' } as const;
