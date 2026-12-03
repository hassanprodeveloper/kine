import { ProviderResumePayloadSchema, ProviderResumeResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { command as testKey } from './test-key';

// PV4: Resume re-tests the saved key. Valid: that provider's waiting attempts (submitted by the user before) go back to
// the scheduler in script order; nothing new is queued. Invalid or quota: the pause stays. Offline: nothing runs (PV6).
export const command = defineCommand({
  type: 'provider.resume',
  payload: ProviderResumePayloadSchema,
  result: ProviderResumeResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    const tested = await testKey.handle(ctx, { provider: p.provider });
    if ('paused' in tested) return tested;
    const tracker = ctx.engine.get('tracker') as { releaseProvider(provider: string): number } | undefined;
    const released = tested.status === 'valid' ? (tracker?.releaseProvider(p.provider) ?? 0) : 0;
    return { status: tested.status, testedAt: tested.testedAt, released };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
