// DL-95 (2), S15-T02: the legacy `@kine/desktop` folder was renamed to `Kine`. A registry `abs_path` under the old
// folder that no longer exists resolves to the same relative path under the new one. Read only; `app.db` is not rewritten.
import { existsSync } from 'node:fs';
import { isAbsolute, join, relative, resolve } from 'node:path';
import type { Paths } from '../host/ports';

export type RegistryPathResolver = (absPath: string) => string;

export function makeRegistryPathResolver(paths: Pick<Paths, 'userData' | 'legacyUserData'>, exists: (p: string) => boolean = existsSync): RegistryPathResolver {
  const legacy = paths.legacyUserData;
  return (absPath) => {
    if (legacy === undefined || exists(absPath)) return absPath;
    const rel = relative(resolve(legacy), resolve(absPath));
    if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return absPath;
    return join(paths.userData, rel);
  };
}
