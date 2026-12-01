import { describe, expect, it } from 'vitest';
import { buildAfterSaves, buildKeyTests, discoverAfterSaves, discoverKeyTests, type KeyTest } from './key-tests';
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

describe('buildAfterSaves', () => {
  const hook = () => undefined;
  it('keys each exported afterSave by its provider folder; ignores other files and files without it', () => {
    const m = buildAfterSaves({
      './byteplus/key-test.ts': { keyTest: fake, afterSave: hook },
      './kling/key-test.ts': { keyTest: fake },
      './openai/models.ts': { afterSave: hook },
      './google/nested/key-test.ts': { afterSave: hook },
    });
    expect([...m.keys()]).toEqual(['byteplus']);
    expect(m.get('byteplus')).toBe(hook);
  });
  it('the real discovery has the BytePlus, Google, Kling, MiniMax and OpenAI hooks', () => {
    expect([...discoverAfterSaves().keys()].sort()).toEqual(['byteplus', 'google', 'kling', 'minimax', 'openai']);
  });
});

describe('discoverKeyTests (real glob)', () => {
  it('finds the providers with a sourced key test: BytePlus, Google, Kling, MiniMax and OpenAI (S6 rule 1)', () => {
    expect([...discoverKeyTests().keys()].sort()).toEqual(['byteplus', 'google', 'kling', 'minimax', 'openai']);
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
