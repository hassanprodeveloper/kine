import { randomUUID } from 'node:crypto';
import { rm, statfs, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { StorageFreeSpacePayloadSchema, StorageFreeSpaceResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

// 10 §11 "Disk check": `fs.statfs` on the volume; bavail (space usable by unprivileged users) x bsize.
// Probe in the nearest existing directory; nothing is created for a folder that does not exist yet.
async function canWrite(dir: string): Promise<boolean> {
  const probe = join(dir, `.kine-write-check-${randomUUID()}`);
  try {
    await writeFile(probe, '', { flag: 'wx' });
  } catch {
    return false;
  }
  await rm(probe, { force: true }).catch(() => undefined);
  return true;
}

// `totalBytes` = blocks x bsize; `writable` = a temp file can be created and removed in the folder.
// A folder the user has not created yet reports the volume of its nearest existing parent.
export const query = defineQuery({
  type: 'storage.freeSpace',
  payload: StorageFreeSpacePayloadSchema,
  result: StorageFreeSpaceResultSchema,
  stream: 'app',
  async handle(ctx, p) {
    // Omitted path: the effective projects root (Q-1-101), the folder project.create would use.
    const path = p.path ?? ctx.engine.get('settings').get('projectsRoot') ?? ctx.engine.paths.projectsRoot;
    if (!isAbsolute(path)) throw kineError('invalid_request', 'The folder path must be absolute', { scope: 'app', at: ctx.now });
    let dir = path;
    for (;;) {
      try {
        const s = await statfs(dir);
        return { freeBytes: s.bavail * s.bsize, totalBytes: s.blocks * s.bsize, writable: await canWrite(dir) };
      } catch (e) {
        const parent = dirname(dir);
        if ((e as NodeJS.ErrnoException).code === 'ENOENT' && parent !== dir && isAbsolute(parent)) {
          dir = parent;
          continue;
        }
        throw kineError('invalid_request', 'Could not read free disk space for this folder', { scope: 'app', at: ctx.now });
      }
    }
  },
});
