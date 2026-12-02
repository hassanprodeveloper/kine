import path from 'node:path';

/** DL-22 / Q-F-26: absolute userData override from KINE_USER_DATA, or null when unset/empty. */
export function resolveUserDataDir(env: Record<string, string | undefined>): string | null {
  const raw = env['KINE_USER_DATA'];
  if (raw === undefined || raw === '') return null;
  return path.resolve(raw);
}

/** DL-95 (1): the app folder under appData. */
export const APP_FOLDER = 'Kine';

/** DL-95 (2): the pre-rename userData folder (package name `@kine/desktop`), moved to APP_FOLDER once. */
export const LEGACY_USER_DATA_NAME = '@kine/desktop';

/** DL-95 (1): KINE_USER_DATA when set, else `<appData>/Kine`. Main always passes this to app.setPath('userData'). */
export function resolveUserDataPath(env: Record<string, string | undefined>, appDataDir: string): string {
  return resolveUserDataDir(env) ?? path.join(appDataDir, APP_FOLDER);
}

export interface MigrateFs {
  existsSync(p: string): boolean;
  renameSync(from: string, to: string): void;
}

/**
 * DL-95 (2): rename `<appData>/@kine/desktop` to `<appData>/Kine` only when the old exists and the new does not.
 * Returns the folder to use; the old one when the rename throws (warned). Nothing is copied or deleted.
 */
export function migrateLegacyUserData(opts: {
  appData: string;
  fs: MigrateFs;
  warn?: (message: string, error: unknown) => void;
}): string {
  const oldDir = path.join(opts.appData, LEGACY_USER_DATA_NAME);
  const newDir = path.join(opts.appData, APP_FOLDER);
  if (!opts.fs.existsSync(oldDir) || opts.fs.existsSync(newDir)) return newDir;
  try {
    opts.fs.renameSync(oldDir, newDir);
    return newDir;
  } catch (error) {
    (opts.warn ?? ((m, e) => console.warn(m, e)))(`Could not move ${oldDir} to ${newDir}; using the old folder this run.`, error);
    return oldDir;
  }
}

/** DL-95 (3): the films root. Windows uses %LOCALAPPDATA%\\Kine\\films when set; everything else, and KINE_USER_DATA, `<userData>/films`. */
export function resolveProjectsRoot(opts: {
  env: Record<string, string | undefined>;
  platform: NodeJS.Platform;
  userData: string;
}): string {
  const local = opts.env['LOCALAPPDATA'];
  if (opts.platform === 'win32' && resolveUserDataDir(opts.env) === null && local !== undefined && local !== '') {
    return path.win32.join(local, APP_FOLDER, 'films');
  }
  return path.join(opts.userData, 'films');
}
