import { ProviderTestKeyPayloadSchema, ProviderTestKeyResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { discoverKeyTests } from '../../providers/key-tests';
import { BYTEPLUS_PROVIDER } from '../../providers/byteplus/errors';
import { isOffline } from '../../providers/pause';
import { providerName } from '../../providers/names';
import { defineCommand, type HandlerCtx } from '../define';
import type { CredentialsRepo } from '../../app/credentials';

// 13 §2 step 3: a free `GET /models` with the saved key. Key stays inside the vault + client; the result and
// the `provider.status` event carry only status/reason (Q-1-28).
export const command = defineCommand({
  type: 'provider.testKey',
  payload: ProviderTestKeyPayloadSchema,
  result: ProviderTestKeyResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    const { engine } = ctx;
    // PV6 / O6: offline, a key test does not run and changes no stored status. "Never a failure."
    if (isOffline(engine)) return { paused: 'offline' as const };
    const scope = { scope: 'provider' as const, provider: p.provider, at: ctx.now };
    const keyTest = discoverKeyTests().get(p.provider);
    if (keyTest === undefined) throw kineError('invalid_request', `Unknown provider "${p.provider}"`, scope);
    const repo = engine.get('credentials');
    // The AK/SK asset-library test is BytePlus-only (Q-2-53).
    if (p.kind === 'access_key') {
      if (p.provider !== BYTEPLUS_PROVIDER) throw kineError('invalid_request', `Unknown provider "${p.provider}"`, scope);
      return testAccessKey(ctx, repo, scope);
    }
    if (repo.get(p.provider, 'api_key') === null) throw kineError('auth_invalid', `No ${providerName(p.provider)} key is saved. Paste one, then test it.`, scope);

    const result = await keyTest(engine);
    switch (result) {
      case 'no_key':
        throw kineError('auth_invalid', `No ${providerName(p.provider)} key is saved. Paste one, then test it.`, scope);
      case 'forbidden':
        throw kineError('permission_denied', `${providerName(p.provider)} denied this key access to the model list. Create a key with model access, then paste it again.`, scope);
      case 'rate_limited':
        throw kineError('rate_limited', `${providerName(p.provider)} is rate limiting requests. Wait a minute, then test the key again.`, { ...scope, retryable: true });
      case 'unreachable':
        throw kineError('network_unreachable', `Could not reach ${providerName(p.provider)}. Check your connection, then test the key again.`, { ...scope, retryable: true });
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

/**
 * Q-2-53: the AK/SK pair is tested against the asset-library control plane (`ListAssetGroups`), not the data plane.
 * A 401/403 is a result (`invalid` + `reason`), not an error, so the UI can show it; the status is written to both rows.
 * No `provider.status` event: that one tracks the data-plane key (the renderer reads these rows from `app.snapshot`).
 */
async function testAccessKey(
  ctx: HandlerCtx,
  repo: CredentialsRepo,
  scope: { scope: 'provider'; provider: string; at: number },
): Promise<{ status: 'valid' | 'invalid'; testedAt: number; reason?: 'auth_invalid' | 'permission_denied' }> {
  const { engine } = ctx;
  const noPair = () => repo.get(BYTEPLUS_PROVIDER, 'access_key') === null || repo.get(BYTEPLUS_PROVIDER, 'secret_key') === null;
  if (noPair()) throw kineError('auth_invalid', 'Save both the Access Key and the Secret Key first', scope);
  // ProjectName is the app setting, the same one registration uses (05 §8 "Scope", Q-2-75).
  const projectName = engine.get('settings').get('provider.byteplus.assetProjectName');
  const result = await engine.get('byteplusControlPlane').testAccess({ projectName });
  if (result.status === 'no_key') throw kineError('auth_invalid', 'Save both the Access Key and the Secret Key first', scope);
  const status = result.status;
  engine.get('appDb').sqlite.transaction(() => {
    // A key may have been removed while the request was in flight: do not record a status for a pair that is gone.
    if (noPair()) throw kineError('invalid_request', 'No key saved', scope);
    repo.setStatus(BYTEPLUS_PROVIDER, 'access_key', status, ctx.now);
    repo.setStatus(BYTEPLUS_PROVIDER, 'secret_key', status, ctx.now);
  })();
  return result.status === 'invalid' ? { status, testedAt: ctx.now, reason: result.code } : { status, testedAt: ctx.now };
}

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
