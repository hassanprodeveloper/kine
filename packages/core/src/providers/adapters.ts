// One adapter registry for every provider (05 §3): a provider module registers its family factories and its status-poll
// settings; `for(modelId)` is lazy and cached, so module init order does not matter.
import type { ModelManifest } from '@kine/schema';
import type { Catalog } from '../catalog';
import type { ModelAdapter } from './types';

/** Status-poll budget of one provider (07 §3). `idsPerCall: 1` = one GET per id, one token each; `> 1` = one batch call of up to that many ids, one token. `list` is the BytePlus list-by-ids path. */
export interface PollSettings {
  qps: number;
  idsPerCall: number;
  list?: { threshold: number; maxIds: number; qps: number };
}

export interface AdapterRegistration {
  families: Record<string, (m: ModelManifest) => ModelAdapter>;
  poll?: PollSettings;
}

export interface AdapterRegistry {
  register(provider: string, r: AdapterRegistration): void;
  /** `undefined` for an unknown model, provider or family. */
  for(modelId: string): ModelAdapter | undefined;
  pollSettings(provider: string): PollSettings | undefined;
}

export function createAdapterRegistry(catalog: () => Catalog): AdapterRegistry {
  const providers = new Map<string, AdapterRegistration>();
  const cache = new Map<string, ModelAdapter>();
  return {
    register(provider, r) {
      if (providers.has(provider)) throw new Error(`adapters: provider ${provider} is already registered`);
      providers.set(provider, r);
    },
    for(modelId) {
      const hit = cache.get(modelId);
      if (hit !== undefined) return hit;
      const m = catalog().get(modelId);
      if (m === undefined) return undefined;
      const make = providers.get(m.provider)?.families[m.family];
      if (make === undefined) return undefined;
      const a = make(m);
      cache.set(modelId, a);
      return a;
    },
    pollSettings: (provider) => providers.get(provider)?.poll,
  };
}
