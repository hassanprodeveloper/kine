import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createBytePlusClient, type BytePlusClient } from './client';
import { createSeedanceAdapter, LIST_BY_IDS_THRESHOLD } from './seedance';
import { createSeedreamAdapter } from './seedream';

declare module '../../modules' {
  interface EngineServices {
    byteplus: BytePlusClient;
    /** Provided by the host wiring (Q-1-21); redeclared here with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const bytePlusModule = defineModule({
  id: 'byteplus',
  dependsOn: ['adapters'],
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_BYTEPLUS_BASE_URL'] : undefined;
    // The key is read lazily on first request, so a later-provided secretStore is fine.
    const secrets: SecretStore = {
      get: (provider, kind) => ctx.get('secretStore').get(provider, kind),
    };
    const client = createBytePlusClient({ secrets, ...(override ? { baseUrl: override } : {}) });
    ctx.provide('byteplus', client);
    ctx.get('adapters').register('byteplus', {
      families: {
        seedance: (m) => createSeedanceAdapter(m, client, { secrets }),
        seedream: (m) => createSeedreamAdapter(m, client, { secrets }),
      },
      // GET 10 QPS (half of the documented 20), list-by-ids 1 QPS at <= 500 ids (07 §3 "Budget", "Batching").
      poll: { qps: 10, idsPerCall: 1, list: { threshold: LIST_BY_IDS_THRESHOLD, maxIds: 500, qps: 1 } },
    });
  },
});

export default bytePlusModule;
