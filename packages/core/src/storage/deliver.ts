// Export delivery (DL-101, 10 §7 Location): move the rendered folder into the user's destination as
// `<destination>/<film-slug>_<scope>_<timestamp>/`, written as `.part` and renamed on the same volume.
import { access, cp, mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { kineError } from '../errors';
import { diskLevel, freeBytesAt } from './disk';

export interface DeliverDeps {
  freeBytes(dir: string): Promise<number>;
  access(dir: string, mode: number): Promise<void>;
  rename(from: string, to: string): Promise<void>;
}
const realDeps: DeliverDeps = { freeBytes: freeBytesAt, access, rename };

export interface DeliverInput {
  /** The rendered folder (`tmp/export-<id>`). */
  sourceDir: string;
  /** Absolute folder the user picked. */
  destination: string;
  filmSlug: string;
  scope: string;
  now: number;
}

async function treeBytes(dir: string): Promise<number> {
  let total = 0;
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    total += e.isDirectory() ? await treeBytes(p) : (await stat(p)).size;
  }
  return total;
}

const exists = (p: string): Promise<boolean> => stat(p).then(() => true, () => false);
const stamp = (ms: number): string => new Date(ms).toISOString().replace(/\.\d+Z$/, '').replace(/[-:]/g, '').replace('T', '-');

export async function deliverExport(input: DeliverInput, over: Partial<DeliverDeps> = {}): Promise<{ path: string }> {
  const deps = { ...realDeps, ...over };
  const { sourceDir, destination, now } = input;
  const err = (code: Parameters<typeof kineError>[0], message: string) => kineError(code, message, { at: now, scope: 'app' });
  if (!path.isAbsolute(destination)) throw err('invalid_request', 'export destination must be an absolute path');
  const st = await stat(destination).catch(() => null);
  if (st === null || !st.isDirectory()) throw err('export_destination_missing', 'Export folder not found');
  try {
    await deps.access(destination, constants.W_OK);
  } catch {
    throw err('export_destination_unwritable', "Can't write to the export folder");
  }
  const size = await treeBytes(sourceDir);
  if (diskLevel(await deps.freeBytes(destination), size) === 'pause') throw err('disk_full', 'Not enough free space in the export folder');

  const base = `${input.filmSlug}_${input.scope}_${stamp(now)}`;
  let name = base;
  for (let n = 2; await exists(path.join(destination, name)); n++) name = `${base}-${n}`;
  const final = path.join(destination, name);
  const part = `${final}.part`;
  await rm(part, { recursive: true, force: true });
  let moved = false; // the rendered files now live in `part` (renamed, not copied)
  try {
    try {
      await deps.rename(sourceDir, part);
      moved = true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EXDEV') throw e;
      await mkdir(part);
      await cp(sourceDir, part, { recursive: true });
    }
    await deps.rename(part, final);
    if (!moved) await rm(sourceDir, { recursive: true, force: true });
  } catch (e) {
    // DL-101 (2): the temp output is kept; a failure after the move puts it back.
    if (moved) await rename(part, sourceDir).catch(() => undefined);
    else await rm(part, { recursive: true, force: true }).catch(() => undefined);
    if (e instanceof Error && e.name === 'KineErrorException') throw e;
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOSPC') throw err('disk_full', 'Not enough free space in the export folder');
    if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') throw err('export_destination_unwritable', "Can't write to the export folder");
    throw e;
  }
  return { path: final };
}
