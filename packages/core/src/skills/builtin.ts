import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Read-only built-in skills (11 §2): `<resources>/skills/<name>/SKILL.md`. None ship yet (Q22). */
export const builtinDir = (resources: string): string => join(resources, 'skills');

export function builtinNames(resources: string): string[] {
  const dir = builtinDir(resources);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'SKILL.md')))
    .map((e) => e.name);
}
