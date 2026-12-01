import type { ModelManifest } from '@kine/schema';
import { describe, expect, it } from 'vitest';
import { createCatalog } from '../catalog';
import { catalogModules } from '../catalog.module';
import { resolveOptionSpecs } from './option-specs';

describe('resolveOptionSpecs', () => {
  it('keeps basic editable params only, with their default', () => {
    const base = { type: 'enum', label: 'L', providerField: 'f', default: 'a' } as const;
    const m = {
      params: [
        { ...base, key: 'ratio', group: 'basic', options: [{ value: 'a', label: 'A' }] },
        { ...base, key: 'fixedOne', group: 'basic', fixed: true },
        { ...base, key: 'hiddenOne', group: 'basic', hidden: true },
        { ...base, key: 'adv', group: 'advanced' },
        { ...base, key: 'nogroup' },
      ],
    } as unknown as ModelManifest;
    const specs = resolveOptionSpecs(m);
    expect(specs.map((s) => s.key)).toEqual(['ratio']);
    expect(specs[0]).toMatchObject({ default: 'a', options: [{ value: 'a', label: 'A' }] });
  });

  it('every shipped manifest resolves specs whose default is a legal value', () => {
    const catalog = createCatalog(catalogModules);
    for (const m of catalog.models()) {
      for (const s of resolveOptionSpecs(m)) {
        if (s.type === 'enum' && s.options !== undefined) expect(s.options.map((o) => o.value)).toContain(s.default);
      }
    }
  });
});
