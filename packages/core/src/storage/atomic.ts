// Atomic text writes (10 §4): tmp/<name>.<rand> -> fsync -> rename over target -> fsync(dir).
import { randomBytes } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, writeSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { resolveInside } from './paths';

function fsyncDir(dir: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch {
    // Windows cannot open a directory for fsync; the rename itself is already durable there.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Writes `text` to `<root>/<rel>` so readers see the old or the new content, never a partial file. */
export function writeTextAtomic(root: string, rel: string, text: string): void {
  const target = resolveInside(root, rel);
  const tmpDir = resolveInside(root, 'tmp');
  mkdirSync(tmpDir, { recursive: true });
  mkdirSync(dirname(target), { recursive: true });
  const tmp = join(tmpDir, `${basename(target)}.${randomBytes(6).toString('hex')}`);
  const fd = openSync(tmp, 'w');
  try {
    const buf = Buffer.from(text, 'utf8');
    for (let off = 0; off < buf.length; ) off += writeSync(fd, buf, off, buf.length - off); // short writes continue
    fsyncSync(fd);
  } catch (e) {
    closeSync(fd);
    rmSync(tmp, { force: true });
    throw e;
  }
  closeSync(fd);
  try {
    renameSync(tmp, target);
  } catch (e) {
    rmSync(tmp, { force: true });
    throw e;
  }
  fsyncDir(dirname(target));
}

/** Startup cleanup (10 §4): deletes everything under `<root>/tmp`; returns the entries removed. */
export function cleanTmp(root: string): number {
  const tmp = resolveInside(root, 'tmp');
  let names: string[];
  try {
    names = readdirSync(tmp);
  } catch {
    return 0;
  }
  for (const n of names) rmSync(join(tmp, n), { recursive: true, force: true });
  return names.length;
}
