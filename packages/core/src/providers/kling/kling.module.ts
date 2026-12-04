import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createKlingClient, type KlingClient } from './client';

declare module '../../modules' {
  interface EngineServices {
    kling: KlingClient;
    /** Provided by the host wiring (Q-1-21); redeclared with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const klingModule = defineModule({
  id: 'kling',
  dependsOn: ['adapters'],
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_KLING_BASE_URL'] : undefined;
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    ctx.provide('kling', createKlingClient({ secrets, ...(override ? { baseUrl: override } : {}) }));
    // 2 QPS, one batch call of up to 50 ids (07 §3). V18-T05 adds the `kling` family.
    ctx.get('adapters').register('kling', { families: {}, poll: { qps: 2, idsPerCall: 50 } });
  },
});

export default klingModule;
