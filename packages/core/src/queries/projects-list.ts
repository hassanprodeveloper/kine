import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { ProjectRegistryEntrySchema, ProjectsListPayloadSchema, ProjectsListResultSchema } from '@kine/schema';
import { projects } from '../app/schema';
import { PROJECT_DB_FILE } from '../project/db';
import { makeRegistryPathResolver } from '../project/registry-path';
import { defineQuery } from './define';

const parseProgress = (json: string | null) => {
  if (json === null) return null;
  try {
    const r = ProjectRegistryEntrySchema.shape.progress.safeParse(JSON.parse(json));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
};

export const query = defineQuery({
  type: 'projects.list',
  payload: ProjectsListPayloadSchema,
  result: ProjectsListResultSchema,
  stream: 'app',
  handle(ctx) {
    const { orm } = ctx.engine.get('appDb');
    const resolvePath = makeRegistryPathResolver(ctx.engine.paths);
    const rows = orm.select().from(projects).where(eq(projects.kind, 'project')).orderBy(desc(projects.lastOpenedAt), projects.name).all();
    return {
      projects: rows.map((r) => {
        // 10 §10: a moved or disconnected project shows "Missing"; the flag follows the disk.
        const missing = !existsSync(join(resolvePath(r.absPath), PROJECT_DB_FILE));
        if (missing !== r.missing) orm.update(projects).set({ missing }).where(eq(projects.id, r.id)).run();
        return {
          id: r.id,
          name: r.name,
          absPath: resolvePath(r.absPath),
          lastOpenedAt: r.lastOpenedAt,
          thumbnailRel: r.thumbnailRel,
          progress: parseProgress(r.progressJson),
          pausedReason: r.pausedReason,
          missing,
        };
      }),
    };
  },
});
