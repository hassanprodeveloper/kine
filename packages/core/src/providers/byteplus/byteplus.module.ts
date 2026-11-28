import type { SecretStore } from '../../host/ports';
import { defineModule } from '../../modules';
import type { Catalog } from '../../catalog';
import type { ModelManifest } from '@kine/schema';
import type { ModelAdapter } from '../types';
import { createBytePlusClient, type BytePlusClient } from './client';
import { createSeedanceAdapter } from './seedance';
import { createSeedreamAdapter } from './seedream';

/** Adapter per manifest id for the BytePlus models whose family has an adapter (05 §3: one class per family). */
export interface ByteplusAdapters {
  for(modelId: string): ModelAdapter | undefined;
}

const FAMILIES: Record<string, (m: ModelManifest, c: BytePlusClient, secrets: SecretStore) => ModelAdapter> = {
  seedance: (m, c, secrets) => createSeedanceAdapter(m, c, { secrets }),
  seedream: (m, c, secrets) => createSeedreamAdapter(m, c, { secrets }),
};

/** Lazy: adapters are created on first use and cached, so module init order does not matter. */
export function createByteplusAdapters(catalog: () => Catalog, client: BytePlusClient, secrets: SecretStore): ByteplusAdapters {
  const cache = new Map<string, ModelAdapter>();
  return {
    for(modelId) {
      const hit = cache.get(modelId);
      if (hit !== undefined) return hit;
      const m = catalog().get(modelId);
      const make = m !== undefined && m.provider === 'byteplus' ? FAMILIES[m.family] : undefined;
      if (m === undefined || make === undefined) return undefined;
      const a = make(m, client, secrets);
      cache.set(modelId, a);
      return a;
    },
  };
}

declare module '../../modules' {
  interface EngineServices {
    byteplus: BytePlusClient;
    byteplusAdapters: ByteplusAdapters;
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
    const client = createBytePlusClient({ secrets, ...(override ? { baseUrl: override } : {}) });
    ctx.provide('byteplus', client);
    ctx.provide('byteplusAdapters', createByteplusAdapters(() => ctx.get('catalog'), client, secrets));
  },
});

export default bytePlusModule;
