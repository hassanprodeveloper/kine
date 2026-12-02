import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeRegistryPathResolver } from './registry-path';

const paths = { userData: '/a/Kine', legacyUserData: '/a/@kine/desktop' };

describe('makeRegistryPathResolver (DL-95 2)', () => {
  it('maps a vanished legacy path to the same relative path under userData', () => {
    const r = makeRegistryPathResolver(paths, () => false);
    expect(r(join('/a/@kine/desktop', 'films', 'x'))).toBe(join('/a/Kine', 'films', 'x'));
  });
  it('keeps a legacy path that still exists', () => {
    expect(makeRegistryPathResolver(paths, () => true)('/a/@kine/desktop/films/x')).toBe('/a/@kine/desktop/films/x');
  });
  it('keeps a path elsewhere (custom root), a sibling prefix, and everything without legacyUserData', () => {
    const r = makeRegistryPathResolver(paths, () => false);
    expect(r('/Users/me/Films/x')).toBe('/Users/me/Films/x');
    expect(r('/a/@kine/desktop-2/x')).toBe('/a/@kine/desktop-2/x');
    expect(makeRegistryPathResolver({ userData: '/a/Kine' }, () => false)('/a/@kine/desktop/x')).toBe('/a/@kine/desktop/x');
  });
});
