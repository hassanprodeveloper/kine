import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createGeminiClient, type GeminiClient } from './client';

declare module '../../modules' {
  interface EngineServices {
    google: GeminiClient;
    /** Provided by the host wiring (Q-1-21); redeclared with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const googleModule = defineModule({
  id: 'google',
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_GOOGLE_BASE_URL'] : undefined;
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    ctx.provide('google', createGeminiClient({ secrets, ...(override ? { baseUrl: override } : {}) }));
  },
});

export default googleModule;
