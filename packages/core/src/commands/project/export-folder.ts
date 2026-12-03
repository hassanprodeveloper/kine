// project.exportFolder (DL-101 (4), 10 §10): copy the whole film folder, without `tmp/` and the lock file, to the folder the user
// picked, through the same delivery as export (`<destination>/<film-slug>_film_<timestamp>/`, `-2` on a collision).
// `project.db` is copied with SQLite's backup API so an open film (WAL) is consistent.
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { eq } from 'drizzle-orm';
import { ProjectExportFolderPayloadSchema, ProjectExportFolderResultSchema } from '@kine/schema';
import { projects } from '../../app/schema';
import { openSqlite } from '../../db/sqlite';
import { kineError } from '../../errors';
import { PROJECT_DB_FILE } from '../../project/db';
import { LOCK_REL } from '../../project/lock';
import { deliverExport } from '../../storage/deliver';
import { defineCommand } from '../define';

const DB_FILES = new Set([PROJECT_DB_FILE, `${PROJECT_DB_FILE}-wal`, `${PROJECT_DB_FILE}-shm`]);

/** What a film folder copy leaves out: scratch space, the lock, and the live database files (copied by backup instead). */
export function isExcluded(rel: string): boolean {
  const norm = rel.split(sep).join('/');
  return norm === 'tmp' || norm.startsWith('tmp/') || norm === LOCK_REL || DB_FILES.has(norm);
}

export const command = defineCommand({
  type: 'project.exportFolder',
  payload: ProjectExportFolderPayloadSchema,
  result: ProjectExportFolderResultSchema,
  stream: 'app',
  async handle(ctx, payload) {
    const { engine } = ctx;
    const row = engine.get('appDb').orm.select().from(projects).where(eq(projects.id, payload.projectId)).get();
    if (row === undefined) throw kineError('invalid_request', `unknown film ${payload.projectId}`, { at: ctx.now });
    let destination = payload.destination;
    if (destination === undefined) {
      const settings = engine.get('settings');
      const { path } = await engine.get('hostRpc').call('dialog.chooseExportFolder', { defaultPath: settings.get('lastExportDir') });
      if (path === null) return { path: null };
      settings.set('lastExportDir', path);
      destination = path;
    }
    const root = row.absPath;
    const staging = await mkdtemp(join(engine.paths.temp, 'kine-film-'));
    try {
      await cp(root, staging, { recursive: true, filter: (src) => !isExcluded(relative(root, src)) });
      const open = engine.get('projects').current(payload.projectId);
      const db = open !== undefined ? open.db.sqlite : openSqlite(join(root, PROJECT_DB_FILE), { nativeBinding: engine.boot.nativeBinding });
      try {
        await db.backup(join(staging, PROJECT_DB_FILE));
      } finally {
        if (open === undefined) db.close();
      }
      const out = await deliverExport({ sourceDir: staging, destination, filmSlug: basename(root), scope: 'film', now: ctx.now });
      return { path: out.path };
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
