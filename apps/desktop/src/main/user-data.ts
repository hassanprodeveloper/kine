import path from 'node:path';

/** DL-22 / Q-F-26: absolute userData override from KINE_USER_DATA, or null when unset/empty. */
export function resolveUserDataDir(env: Record<string, string | undefined>): string | null {
  const raw = env['KINE_USER_DATA'];
  if (raw === undefined || raw === '') return null;
  return path.resolve(raw);
}
