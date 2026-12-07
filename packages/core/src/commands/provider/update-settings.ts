import { ProviderUpdateSettingsPayloadSchema, ProviderUpdateSettingsResultSchema } from '@kine/schema';
import { assertConcurrency, createProviderSettingsRepo } from '../../app/provider-settings';
import { kineError } from '../../errors';
import { defineCommand } from '../define';

/** provider.updateSettings (03 §3, DL-08, PL-22): lower the concurrency, never raise it above the documented maximum. */
export const command = defineCommand({
  type: 'provider.updateSettings',
  payload: ProviderUpdateSettingsPayloadSchema,
  result: ProviderUpdateSettingsResultSchema,
  stream: 'app',
  handle(ctx, p) {
    const models = ctx.engine.get('catalog').models();
    if (!models.some((m) => m.provider === p.provider && m.family === p.family))
      throw kineError('invalid_request', `unknown model family "${p.provider}/${p.family}"`, { scope: 'provider' });
    if (p.concurrency !== undefined) assertConcurrency(models, p.provider, p.family, p.concurrency);
    createProviderSettingsRepo(ctx.engine.get('appDb')).update(p.provider, p.family, {
      ...(p.concurrency !== undefined ? { concurrency: p.concurrency } : {}),
      ...(p.accountTier !== undefined ? { accountTier: p.accountTier } : {}),
      ...(p.enabled !== undefined ? { enabled: p.enabled } : {}),
    });
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
