import { ProviderSaveKeyPayloadSchema, ProviderSaveKeyResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

// Q-1-28: the key crosses the renderer only in this payload; the result is last4 + status.
export const command = defineCommand({
  type: 'provider.saveKey',
  payload: ProviderSaveKeyPayloadSchema,
  result: ProviderSaveKeyResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    const { last4 } = await ctx.engine.get('secretVault').save(p.provider, p.kind, p.value);
    return { last4, status: 'untested' as const };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
