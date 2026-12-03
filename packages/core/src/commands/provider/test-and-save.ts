import { ProviderTestAndSavePayloadSchema, ProviderTestAndSaveResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { discoverAfterSaves, discoverKeyTests } from '../../providers/key-tests';
import { providerName } from '../../providers/names';
import { isOffline } from '../../providers/pause';
import { defineCommand } from '../define';

// O5 / PV3: "Kine tests it before saving". The pasted key is tested in memory through the provider's key test
// and goes to the vault (main process) only when the result is `valid` or `quota`. The key is in the payload
// only (Q-1-28): the result and the `provider.status` event carry last4 and status, and no error repeats it.
export const command = defineCommand({
  type: 'provider.testAndSave',
  payload: ProviderTestAndSavePayloadSchema,
  result: ProviderTestAndSaveResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    const { engine } = ctx;
    // PV6 / O6: offline, a key test does not run and changes no stored status. "Never a failure."
    if (isOffline(engine)) return { paused: 'offline' as const };
    const scope = { scope: 'provider' as const, provider: p.provider, at: ctx.now };
    const keyTest = discoverKeyTests().get(p.provider);
    if (keyTest === undefined) throw kineError('invalid_request', `Unknown provider "${p.provider}"`, scope);

    const result = await keyTest(engine, p.value);
    switch (result) {
      case 'invalid':
      case 'no_key': // cannot happen with a candidate key; refused like a rejected key
        throw kineError('auth_invalid', `Key rejected by ${providerName(p.provider)}. Paste it again.`, scope);
      case 'forbidden':
        throw kineError('permission_denied', `${providerName(p.provider)} denied this key access to the model list. Create a key with model access, then paste it again.`, scope);
      case 'rate_limited':
        throw kineError('rate_limited', `${providerName(p.provider)} is rate limiting requests. Wait a minute, then test the key again.`, { ...scope, retryable: true });
      case 'unreachable':
        throw kineError('network_unreachable', `Could not reach ${providerName(p.provider)}. Check your connection, then test the key again.`, { ...scope, retryable: true });
      default:
        break;
    }

    const status = result; // 'valid' | 'quota'
    const { last4 } = await engine.get('secretVault').save(p.provider, 'api_key', p.value);
    discoverAfterSaves().get(p.provider)?.(engine); // only after the save succeeded
    const repo = engine.get('credentials');
    const events = engine.get('appEvents');
    events.transaction(
      (fn) => engine.get('appDb').sqlite.transaction(fn)(),
      () => {
        repo.setStatus(p.provider, 'api_key', status, ctx.now);
        events.emit(
          [
            {
              type: 'provider.status',
              entityId: p.provider,
              data: { provider: p.provider, state: status === 'valid' ? 'ok' : 'paused', reason: status === 'valid' ? null : 'quota_exhausted' },
            },
          ],
          ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
        );
      },
    );
    return { status, last4, testedAt: ctx.now };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
