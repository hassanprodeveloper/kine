// look.registerIdentity (03 §3): manual (re)registration of a locked character look in the BytePlus asset library (05 §8).
// Returns once the row is `pending` (or already `failed` fast); progress arrives as `identity.updated`.
import { LookRegisterIdentityPayloadSchema, LookRegisterIdentityResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'look.registerIdentity',
  payload: LookRegisterIdentityPayloadSchema,
  result: LookRegisterIdentityResultSchema,
  stream: 'project',
  handle(ctx, { lookId }) {
    const open = openUnlockedProject(ctx);
    const { identityId, status } = ctx.engine.get('identityRegistration').start(open.id, lookId);
    return { lookId, identityId, status };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
