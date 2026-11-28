import { ProviderTestKeyPayloadSchema, ProviderTestKeyResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { BYTEPLUS_PROVIDER } from '../../providers/byteplus/errors';
import { defineCommand } from '../define';

// 13 §2 step 3: a free `GET /models` with the saved key. Key stays inside the vault + client; the result and
// the `provider.status` event carry only status/reason (Q-1-28).
export const command = defineCommand({
  type: 'provider.testKey',
  payload: ProviderTestKeyPayloadSchema,
  result: ProviderTestKeyResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    const { engine } = ctx;
    const scope = { scope: 'provider' as const, provider: p.provider, at: ctx.now };
    if (p.provider !== BYTEPLUS_PROVIDER) throw kineError('invalid_request', `Unknown provider "${p.provider}"`, scope);
    const repo = engine.get('credentials');
    if (repo.get(p.provider, 'api_key') === null) throw kineError('auth_invalid', 'No API key is saved for this provider', scope);

    const client = engine.get('byteplus');
    client.clearKeyCache(); // the saved key may have been replaced since the client cached it
    const result = await client.testKey();
    switch (result) {
      case 'no_key':
        throw kineError('auth_invalid', 'No API key is saved for this provider', scope);
      case 'forbidden':
        throw kineError('permission_denied', 'The provider denied this key access to the model list', scope);
      case 'rate_limited':
        throw kineError('rate_limited', 'The provider is rate limiting requests; try again shortly', { ...scope, retryable: true });
      case 'unreachable':
        throw kineError('network_unreachable', 'Could not reach the provider; check your connection', { ...scope, retryable: true });
      default:
        break;
    }

    const status = result; // 'valid' | 'invalid' | 'quota'
    const events = engine.get('appEvents');
    events.transaction(
      (fn) => engine.get('appDb').sqlite.transaction(fn)(),
      () => {
        // The key may have been removed while the request was in flight: do not record or announce a status.
        if (repo.get(p.provider, 'api_key') === null) throw kineError('invalid_request', 'No key saved', scope);
        repo.setStatus(p.provider, 'api_key', status, ctx.now);
        events.emit(
          [
            {
              type: 'provider.status',
              entityId: p.provider,
              data: {
                provider: p.provider,
                state: status === 'valid' ? 'ok' : 'paused',
                reason: status === 'valid' ? null : status === 'invalid' ? 'auth_invalid' : 'quota_exhausted',
              },
            },
          ],
          ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
        );
      },
    );
    return { status, testedAt: ctx.now };
  },
});
