import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createBytePlusClient, type BytePlusClient } from './client';

declare module '../../modules' {
  interface EngineServices {
    byteplus: BytePlusClient;
    /** Provided by the host wiring (Q-1-21); redeclared here with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const bytePlusModule = defineModule({
  id: 'byteplus',
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_BYTEPLUS_BASE_URL'] : undefined;
    // The key is read lazily on first request, so a later-provided secretStore is fine.
    const secrets: SecretStore = {
      get: (provider, kind) => ctx.get('secretStore').get(provider, kind),
    };
    ctx.provide(
      'byteplus',
      createBytePlusClient({ secrets, ...(override ? { baseUrl: override } : {}) }),
    );
  },
});

export default bytePlusModule;
