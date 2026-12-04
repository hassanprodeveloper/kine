// Adapter registry (V18-T01): one provider-neutral `for(modelId)` + per-provider poll settings.
import { describe, expect, it } from 'vitest';
import type { ModelManifest } from '@kine/schema';
import type { Catalog } from '../catalog';
import { createAdapterRegistry } from './adapters';
import type { ModelAdapter } from './types';

const man = (id: string, provider: string, family: string) => ({ id, provider, family }) as unknown as ModelManifest;
const models = [man('x-1', 'x', 'f'), man('x-2', 'x', 'other'), man('y-1', 'y', 'f')];
const catalog = { get: (id: string) => models.find((m) => m.id === id), models: () => models, availability: () => [] } as unknown as Catalog;
const make = (m: ModelManifest) => ({ manifest: m }) as unknown as ModelAdapter;

describe('createAdapterRegistry', () => {
  it('finds a registered family and caches per model id', () => {
    const reg = createAdapterRegistry(() => catalog);
    reg.register('x', { families: { f: make } });
    const a = reg.for('x-1');
    expect(a?.manifest.id).toBe('x-1');
    expect(reg.for('x-1')).toBe(a);
  });

  it('returns undefined for an unknown model, provider or family', () => {
    const reg = createAdapterRegistry(() => catalog);
    reg.register('x', { families: { f: make } });
    expect(reg.for('nope')).toBeUndefined();
    expect(reg.for('y-1')).toBeUndefined();
    expect(reg.for('x-2')).toBeUndefined();
  });

  it('throws when a provider registers twice', () => {
    const reg = createAdapterRegistry(() => catalog);
    reg.register('x', { families: {} });
    expect(() => reg.register('x', { families: {} })).toThrow();
  });

  it('serves poll settings per provider', () => {
    const reg = createAdapterRegistry(() => catalog);
    reg.register('x', { families: {}, poll: { qps: 2, idsPerCall: 50 } });
    expect(reg.pollSettings('x')).toEqual({ qps: 2, idsPerCall: 50 });
    expect(reg.pollSettings('y')).toBeUndefined();
  });
});
