import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createGptImageAdapter } from './adapter';
import { createOpenAiClient, type OpenAiClient } from './client';

declare module '../../modules' {
  interface EngineServices {
    openai: OpenAiClient;
    /** Provided by the host wiring (Q-1-21); redeclared with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const openaiModule = defineModule({
  id: 'openai',
  dependsOn: ['adapters'],
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_OPENAI_BASE_URL'] : undefined;
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    const client = createOpenAiClient({ secrets, ...(override ? { baseUrl: override } : {}) });
    ctx.provide('openai', client);
    ctx.get('adapters').register('openai', { families: { 'gpt-image': (m) => createGptImageAdapter(m, client) } }); // sync: no poll settings
  },
});

export default openaiModule;
