import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  APP_FOLDER,
  LEGACY_USER_DATA_NAME,
  migrateLegacyUserData,
  resolveProjectsRoot,
  resolveUserDataDir,
  resolveUserDataPath,
} from './user-data';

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

describe('resolveUserDataPath (DL-95 (1))', () => {
  const appData = path.resolve('/tmp/appdata');
  it('defaults to <appData>/Kine', () => {
    expect(APP_FOLDER).toBe('Kine');
    expect(resolveUserDataPath({}, appData)).toBe(path.join(appData, 'Kine'));
  });
  it('honours KINE_USER_DATA', () => {
    const abs = path.resolve('/tmp/kine-abs');
    expect(resolveUserDataPath({ KINE_USER_DATA: abs }, appData)).toBe(abs);
  });
});

describe('migrateLegacyUserData (DL-95 (2))', () => {
  const appData = path.resolve('/tmp/appdata');
  const oldDir = path.join(appData, LEGACY_USER_DATA_NAME);
  const newDir = path.join(appData, 'Kine');
  const mk = (existing: string[], renameImpl?: () => void) => {
    const rename = vi.fn(renameImpl ?? (() => undefined));
    return { fs: { existsSync: (p: string) => existing.includes(p), renameSync: rename, mkdirSync: vi.fn() }, rename };
  };

  it('moves the old folder when only it exists', () => {
    const { fs, rename } = mk([oldDir]);
    expect(migrateLegacyUserData({ appData, fs })).toBe(newDir);
    expect(rename).toHaveBeenCalledWith(oldDir, newDir);
  });
  it('leaves both untouched when both exist', () => {
    const { fs, rename } = mk([oldDir, newDir]);
    expect(migrateLegacyUserData({ appData, fs })).toBe(newDir);
    expect(rename).not.toHaveBeenCalled();
  });
  it('leaves the new folder when only it exists', () => {
    const { fs, rename } = mk([newDir]);
    expect(migrateLegacyUserData({ appData, fs })).toBe(newDir);
    expect(rename).not.toHaveBeenCalled();
  });
  it('keeps the old folder and warns when the rename throws', () => {
    const warn = vi.fn();
    const { fs } = mk([oldDir], () => {
      throw new Error('EBUSY');
    });
    expect(migrateLegacyUserData({ appData, fs, warn })).toBe(oldDir);
    expect(warn).toHaveBeenCalled();
  });
});

describe('resolveProjectsRoot (DL-95 (3))', () => {
  const userData = path.resolve('/tmp/appdata/Kine');
  it('is <userData>/films on macOS and Linux', () => {
    for (const platform of ['darwin', 'linux'] as const) {
      expect(resolveProjectsRoot({ env: {}, platform, userData })).toBe(path.join(userData, 'films'));
    }
  });
  it('uses %LOCALAPPDATA%\\Kine\\films on Windows', () => {
    expect(resolveProjectsRoot({ env: { LOCALAPPDATA: 'C:\\Users\\a\\AppData\\Local' }, platform: 'win32', userData })).toBe(
      'C:\\Users\\a\\AppData\\Local\\Kine\\films',
    );
  });
  it('falls back to <userData>/films on Windows when LOCALAPPDATA is unset or empty', () => {
    expect(resolveProjectsRoot({ env: {}, platform: 'win32', userData })).toBe(path.join(userData, 'films'));
    expect(resolveProjectsRoot({ env: { LOCALAPPDATA: '' }, platform: 'win32', userData })).toBe(path.join(userData, 'films'));
  });
  it('KINE_USER_DATA wins on every platform', () => {
    const abs = path.resolve('/tmp/kine-abs');
    for (const platform of ['darwin', 'linux', 'win32'] as const) {
      expect(
        resolveProjectsRoot({ env: { KINE_USER_DATA: abs, LOCALAPPDATA: 'C:\\L' }, platform, userData: abs }),
      ).toBe(path.join(abs, 'films'));
    }
  });
});
