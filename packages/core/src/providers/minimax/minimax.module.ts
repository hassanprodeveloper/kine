import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createMinimaxClient, type MinimaxClient } from './client';

declare module '../../modules' {
  interface EngineServices {
    minimax: MinimaxClient;
    /** Provided by the host wiring (Q-1-21); redeclared with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const minimaxModule = defineModule({
  id: 'minimax',
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_MINIMAX_BASE_URL'] : undefined;
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    ctx.provide('minimax', createMinimaxClient({ secrets, ...(override ? { baseUrl: override } : {}) }));
  },
});

export default minimaxModule;
