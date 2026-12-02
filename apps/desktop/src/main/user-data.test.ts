import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveUserDataDir, resolveUserDataPath } from './user-data';

describe('resolveUserDataDir', () => {
  it('returns null when unset or empty', () => {
    expect(resolveUserDataDir({})).toBeNull();
    expect(resolveUserDataDir({ KINE_USER_DATA: '' })).toBeNull();
  });
  it('resolves a relative path to absolute', () => {
    expect(resolveUserDataDir({ KINE_USER_DATA: 'rel/dir' })).toBe(path.resolve('rel/dir'));
  });
  it('keeps an absolute path', () => {
    const abs = path.resolve('/tmp/kine-abs');
    expect(resolveUserDataDir({ KINE_USER_DATA: abs })).toBe(abs);
  });
});

describe('resolveUserDataPath (DL-76)', () => {
  const appData = path.resolve('/tmp/appdata');
  it('defaults to <appData>/@kine/desktop, the pre-rename folder', () => {
    expect(resolveUserDataPath({}, appData)).toBe(path.join(appData, '@kine', 'desktop'));
  });
  it('honours KINE_USER_DATA', () => {
    const abs = path.resolve('/tmp/kine-abs');
    expect(resolveUserDataPath({ KINE_USER_DATA: abs }, appData)).toBe(abs);
  });
});
