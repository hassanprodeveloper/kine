import path from 'node:path';

/** DL-22 / Q-F-26: absolute userData override from KINE_USER_DATA, or null when unset/empty. */
export function resolveUserDataDir(env: Record<string, string | undefined>): string | null {
  const raw = env['KINE_USER_DATA'];
  if (raw === undefined || raw === '') return null;
  return path.resolve(raw);
}

/** DL-76: the userData folder before the app was renamed (package name `@kine/desktop`). Pinned so productName "Kine" never moves it. */
export const DEFAULT_USER_DATA_NAME = '@kine/desktop';

/** DL-76: KINE_USER_DATA when set, else `<appData>/@kine/desktop`. Main always passes this to app.setPath('userData'). */
export function resolveUserDataPath(env: Record<string, string | undefined>, appDataDir: string): string {
  return resolveUserDataDir(env) ?? path.join(appDataDir, DEFAULT_USER_DATA_NAME);
}
