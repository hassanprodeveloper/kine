// storage.deleteUnselectedTakes (03 §3, 10 §11): dry run lists the takes and bytes; the real run moves the files to the OS trash.
import { StorageDeleteUnselectedTakesPayloadSchema, StorageDeleteUnselectedTakesResultSchema } from '@kine/schema';
import { applyDeleteUnselected, planDeleteUnselected } from '../../storage/cleanup';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'storage.deleteUnselectedTakes',
  payload: StorageDeleteUnselectedTakesPayloadSchema,
  result: StorageDeleteUnselectedTakesResultSchema,
  stream: 'project',
  async handle(ctx, { scope, id, dryRun }) {
    const open = openUnlockedProject(ctx);
    const plan = planDeleteUnselected(open.db.sqlite, open.root, scope, id);
    if (!dryRun) {
      const rpc = ctx.engine.get('hostRpc');
      await applyDeleteUnselected(open.db.sqlite, open.root, plan, async (absPath) => void (await rpc.call('shell.trashItem', { absPath })), ctx.now);
    }
    return plan;
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: true, spend: 'none' } as const;
