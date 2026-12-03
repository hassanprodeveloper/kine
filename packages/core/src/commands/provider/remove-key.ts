import { ProviderRemoveKeyPayloadSchema, ProviderRemoveKeyResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'provider.removeKey',
  payload: ProviderRemoveKeyPayloadSchema,
  result: ProviderRemoveKeyResultSchema,
  stream: 'app',
  handle(ctx, p) {
    ctx.engine.get('secretVault').remove(p.provider, p.kind);
    return {};
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
