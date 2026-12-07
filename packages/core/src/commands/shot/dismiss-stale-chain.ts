// shot.dismissStaleChain (V14-T01, 6.04): clears the stale-chain warning of a chained shot without regenerating it.
import { ShotDismissStaleChainPayloadSchema, ShotDismissStaleChainResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'shot.dismissStaleChain',
  payload: ShotDismissStaleChainPayloadSchema,
  result: ShotDismissStaleChainResultSchema,
  stream: 'project',
  handle(ctx, { shotId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT stale_chain_at AS at FROM shot WHERE id = ?').get(shotId) as { at: number | null } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      if (row.at !== null) {
        tx.sqlite.prepare('UPDATE shot SET stale_chain_at = NULL WHERE id = ?').run(shotId);
        open.events.emit([{ type: 'shot.upserted', entityId: shotId, data: { stale_chain_at: null } }], { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id });
      }
      return { shotId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: false, spend: 'none' } as const;
