// Path containment (12 §7): every file the engine touches under a project root resolves through here.
import { lstatSync, realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { kineError } from '../errors';

const isInside = (root: string, p: string): boolean => {
  const rel = relative(root, p);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
};

const outside = (rel: string) => kineError('invalid_request', `path is outside the project folder: ${rel}`);

/** True for POSIX-absolute, drive-letter and UNC forms, whatever the host OS. */
const looksAbsolute = (rel: string): boolean =>
  isAbsolute(rel) || /^[a-zA-Z]:[\\/]/.test(rel) || rel.startsWith('\\\\') || rel.startsWith('/');

/**
 * Resolves `rel` against `root` and returns the absolute path. Rejects absolute paths, `..`
 * escapes and symlinks (existing or dangling) that lead outside the root; the target need not exist.
 */
export function resolveInside(root: string, rel: string): string {
  if (rel === '' || rel.includes('\0')) throw kineError('invalid_request', 'invalid project path');
  if (looksAbsolute(rel)) throw kineError('invalid_request', `absolute path not allowed: ${rel}`);
  const rootReal = realpathSync(root);
  const target = resolve(rootReal, rel.replace(/\\/g, sep));
  if (!isInside(rootReal, target)) throw outside(rel);
  // Follow symlinks: check the deepest path component that exists (lstat sees dangling links too).
  let probe = target;
  for (;;) {
    try {
      lstatSync(probe);
      break;
    } catch {
      const parent = dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
  }
  let real: string;
  try {
    real = realpathSync(probe);
  } catch {
    throw outside(rel);
  }
  if (!isInside(rootReal, real)) throw outside(rel);
  return target;
}

/** Forward-slash path relative to `root` (the form stored in the database, 10 §1). */
export function toRelPosix(root: string, abs: string): string {
  const base = isInside(root, abs) ? root : realpathSync(root);
  if (!isInside(base, abs)) throw outside(abs);
  return relative(base, abs).split(sep).join('/');
}
