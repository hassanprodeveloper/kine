// PV1 mapping of a provider's api_key credential status to its list state (A-19):
// valid -> connected; quota -> paused; invalid -> rejected (its jobs pause too, A-26); none/untested -> not connected.
import type { CredentialStatus } from '../app/credentials';

export type ProviderState = 'connected' | 'paused' | 'rejected' | 'not_connected';
export type ProviderStateReason = 'quota_exhausted' | 'auth_invalid';

export function providerState(status: CredentialStatus | null): { state: ProviderState; reason: ProviderStateReason | null } {
  switch (status) {
    case 'valid':
      return { state: 'connected', reason: null };
    case 'quota':
      return { state: 'paused', reason: 'quota_exhausted' };
    case 'invalid':
      return { state: 'rejected', reason: 'auth_invalid' };
    default:
      return { state: 'not_connected', reason: null };
  }
}
