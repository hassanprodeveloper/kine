// storage.purgeProxies (03 §3, 10 §11): proxies are regenerable, so the files are deleted and the rows set `deleted`.
import { StoragePurgeProxiesPayloadSchema, StoragePurgeProxiesResultSchema } from '@kine/schema';
import { applyPurgeProxies, planPurgeProxies } from '../../storage/cleanup';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'storage.purgeProxies',
  payload: StoragePurgeProxiesPayloadSchema,
  result: StoragePurgeProxiesResultSchema,
  stream: 'project',
  handle(ctx, { dryRun }) {
    const open = openUnlockedProject(ctx);
    const plan = planPurgeProxies(open.db.sqlite, open.root);
    if (!dryRun) applyPurgeProxies(open.db.sqlite, open.root, plan);
    return plan;
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
