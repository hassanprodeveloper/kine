import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createMinimaxAdapter } from './adapter';
import { createMinimaxClient, type MinimaxClient } from './client';
import { MINIMAX_PROVIDER } from './errors';
import { createMinimaxTasks } from './tasks';

declare module '../../modules' {
  interface EngineServices {
    minimax: MinimaxClient;
    /** Provided by the host wiring (Q-1-21); redeclared with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const minimaxModule = defineModule({
  id: 'minimax',
  dependsOn: ['adapters'],
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_MINIMAX_BASE_URL'] : undefined;
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    const client = createMinimaxClient({ secrets, ...(override ? { baseUrl: override } : {}) });
    ctx.provide('minimax', client);
    const tasks = createMinimaxTasks(client, {
      redact: async () => {
        const k = await secrets.get(MINIMAX_PROVIDER, 'api_key');
        return k ? [k] : [];
      },
    });
    // Async family; 07 §3: MiniMax polls at ≤ 2 QPS with up to 20 ids per list call.
    ctx.get('adapters').register(MINIMAX_PROVIDER, {
      families: { minimax: (m) => createMinimaxAdapter(m, tasks) },
      poll: { qps: 2, idsPerCall: 20 },
    });
  },
});

export default minimaxModule;
