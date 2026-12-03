// Folder tree created with a project (10 §1). `sheets/`, `skills/` and `audio/` are created by the
// slices that first write there; scene and shot folders are created with their entities.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

export const PROJECT_FOLDERS = [
  '.kine',
  'context',
  'context/history',
  'context/runs',
  'script',
  'scenes',
  'proxies',
  'imports',
  'exports',
  'tmp',
] as const;

/** Creates `root` (which must not exist yet) and its fixed subfolders. */
export function createProjectFolders(root: string): void {
  mkdirSync(root); // throws EEXIST for a folder that is not ours: nothing below runs, nothing is removed
  try {
    for (const f of PROJECT_FOLDERS) mkdirSync(join(root, f), { recursive: true });
  } catch (e) {
    rmSync(root, { recursive: true, force: true });
    throw e;
  }
}
