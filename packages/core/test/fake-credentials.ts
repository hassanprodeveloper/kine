// Test engines have no vault: this stands in for `credentials` with a valid key for every provider in the catalog (DL-93 usable set).
import { catalogModules } from '../src/catalog.module';

export function fakeCredentials(): { list(): { provider: string; kind: 'api_key'; last4: null; status: 'valid'; testedAt: null }[] } {
  const providers = new Set(
    Object.values(catalogModules).map((m) => (m as { manifest: { provider: string } }).manifest.provider),
  );
  return { list: () => [...providers].map((provider) => ({ provider, kind: 'api_key' as const, last4: null, status: 'valid' as const, testedAt: null })) };
}
