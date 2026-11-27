import { ModelManifestSchema, querySchemas } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCatalog } from './catalog';
import catalogModule from './catalog.module';
import type { EngineContext, EngineServices } from './modules';
import { manifest as seedance } from './providers/byteplus/models/seedance-2-5';
import { query } from './queries/catalog-models';

function ctx(): EngineContext {
  const svc = new Map<string, unknown>();
  return {
    provide: (k: keyof EngineServices, v: unknown) => void svc.set(k, v),
    get: (k: keyof EngineServices) => svc.get(k),
    has: (k: keyof EngineServices) => svc.has(k),
  } as unknown as EngineContext;
}

describe('catalog', () => {
  it('catalog.models returns seedance-2.5 through the module and query', async () => {
    const engine = ctx();
    await catalogModule.init(engine);
    const out = await query.handle({ client: { id: 'c', permissions: [] }, now: 0, engine }, {});
    expect(out.models.map((m) => m.id)).toEqual(['seedance-2.5']);
    const contract = querySchemas['catalog.models'];
    expect(() => contract?.result.parse(out)).not.toThrow();
  });
  it('rejects an invalid manifest at boot with a KineErrorException', () => {
    expect(() => createCatalog({ './x.ts': { manifest: { id: 'x' } } })).toThrowError(
      expect.objectContaining({ name: 'KineErrorException' }),
    );
  });
  it('rejects duplicate ids', () => {
    expect(() =>
      createCatalog({
        './a.ts': { manifest: seedance },
        './b.ts': { manifest: seedance },
      }),
    ).toThrow(/duplicate/);
  });
  it('rejects a manifest whose defaults violate its block rules', () => {
    const bad = ModelManifestSchema.parse({
      ...seedance,
      params: seedance.params.map((p) => (p.key === 'draft' ? { ...p, default: true } : p)),
    });
    expect(() => createCatalog({ './bad.ts': { manifest: bad } })).toThrow(
      /defaults violate rule SE-3/,
    );
  });
  it('get() finds by id', () => {
    expect(
      createCatalog({ './a.ts': { manifest: seedance } }).get('seedance-2.5')?.providerModelId,
    ).toBe(seedance.providerModelId);
  });
});
