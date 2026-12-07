// credits.delete (V12-T06, 03 §3 `credits`): removes a stored entry; derived rows cannot be deleted. No event.
import { CreditsDeletePayloadSchema, CreditsDeleteResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'credits.delete',
  payload: CreditsDeletePayloadSchema,
  result: CreditsDeleteResultSchema,
  stream: 'project',
  handle(ctx, { id }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      if (tx.sqlite.prepare('DELETE FROM credit_entry WHERE id = ?').run(id).changes === 0) {
        throw kineError('invalid_request', `unknown credit entry ${id}`, { at: ctx.now });
      }
      return { id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: false, spend: 'none' } as const;
