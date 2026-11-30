import { describe, expect, it } from 'vitest';
import { buildKeyTests, discoverKeyTests, type KeyTest } from './key-tests';
import { providerName } from './names';

const fake: KeyTest = async () => 'valid';

describe('buildKeyTests (pure, takes the glob map)', () => {
  it('keys each key-test file by its provider folder', () => {
    const m = buildKeyTests({ './byteplus/key-test.ts': { keyTest: fake }, './kling/key-test.ts': { keyTest: fake } });
    expect([...m.keys()].sort()).toEqual(['byteplus', 'kling']);
    expect(m.get('kling')).toBe(fake);
  });

  it('ignores files that do not export keyTest and paths that are not <id>/key-test.ts', () => {
    const m = buildKeyTests({
      './minimax/key-test.ts': {},
      './openai/models.ts': { keyTest: fake },
      './google/nested/key-test.ts': { keyTest: fake },
    });
    expect(m.size).toBe(0);
  });
});

describe('discoverKeyTests (real glob)', () => {
  it('finds BytePlus and only BytePlus (the only provider with a sourced key test, S6 rule 1)', () => {
    expect([...discoverKeyTests().keys()]).toEqual(['byteplus']);
  });
});

describe('providerName', () => {
  it('has one display name per manifest provider and falls back to the id', () => {
    expect(providerName('byteplus')).toBe('BytePlus');
    expect(providerName('kling')).toBe('Kling');
    expect(providerName('minimax')).toBe('MiniMax');
    expect(providerName('openai')).toBe('OpenAI');
    expect(providerName('google')).toBe('Google');
    expect(providerName('zzz')).toBe('zzz');
  });
});
