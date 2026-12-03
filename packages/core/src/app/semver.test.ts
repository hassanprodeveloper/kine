import { describe, expect, it } from 'vitest';
import { compareSemver, parseSemver } from './semver';

describe('compareSemver (SemVer 2.0 precedence)', () => {
  it('orders prereleases below the release', () => {
    expect(compareSemver('1.2.0', '1.2.0-beta.2')).toBe(1);
    expect(compareSemver('1.2.0-beta.2', '1.2.0-beta.1')).toBe(1);
    expect(compareSemver('1.2.0-beta.1', '1.2.0')).toBe(-1);
  });
  it('compares numerically, not as text', () => {
    expect(compareSemver('1.10.0', '1.9.9')).toBe(1);
    expect(compareSemver('1.2.0-beta.10', '1.2.0-beta.9')).toBe(1);
  });
  it('ignores build metadata', () => {
    expect(compareSemver('1.2.0+a', '1.2.0+b')).toBe(0);
    expect(compareSemver('1.2.0+5', '1.2.0')).toBe(0);
  });
  it('orders identifiers: numeric below alphanumeric, shorter set below longer', () => {
    expect(compareSemver('1.0.0-1', '1.0.0-alpha')).toBe(-1);
    expect(compareSemver('1.0.0-alpha', '1.0.0-alpha.1')).toBe(-1);
    expect(compareSemver('1.0.0-alpha', '1.0.0-beta')).toBe(-1);
  });
  it('accepts a leading v on a tag and rejects non-semver', () => {
    expect(parseSemver('v1.2.3')?.major).toBe(1);
    expect(parseSemver('nightly')).toBeNull();
    expect(parseSemver('1.2')).toBeNull();
  });
});
