import type { ModelManifest } from '@kine/schema';
import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import { createGeminiImageAdapter, GEMINI_FLASH_SLOTS, GEMINI_PRO_SLOTS, type GeminiSlots } from './adapter';
import { createGeminiClient, type GeminiClient } from './client';

/**
 * GM-1 slot counts (06 §2.3). The two shapes differ exactly where the manifests do: 3.1 Flash and 2.1 offer the extreme
 * ratios (1:4, 4:1, 1:8, 8:1) and have 10 object + 4 character slots; 3 Pro has neither and adds a style slot.
 */
const slotsFor = (m: ModelManifest): GeminiSlots => (m.capabilities.aspectRatios.includes('1:8') ? GEMINI_FLASH_SLOTS : GEMINI_PRO_SLOTS);

declare module '../../modules' {
  interface EngineServices {
    google: GeminiClient;
    /** Provided by the host wiring (Q-1-21); redeclared with the identical type so this module type-checks alone. */
    secretStore: SecretStore;
  }
}

export const googleModule = defineModule({
  id: 'google',
  dependsOn: ['adapters'],
  init(ctx) {
    // Base URL override is honored only in test builds (Q-1-26, 14 §7).
    const override = ctx.boot.testMode ? process.env['KINE_TEST_GOOGLE_BASE_URL'] : undefined;
    const secrets: SecretStore = { get: (provider, kind) => ctx.get('secretStore').get(provider, kind) };
    const client = createGeminiClient({ secrets, ...(override ? { baseUrl: override } : {}) });
    ctx.provide('google', client);
    // Sync family: no status polling (05 §3).
    ctx.get('adapters').register('google', {
      families: { 'gemini-image': (m) => createGeminiImageAdapter(m, client, { slots: slotsFor(m) }) },
    });
  },
});

export default googleModule;
