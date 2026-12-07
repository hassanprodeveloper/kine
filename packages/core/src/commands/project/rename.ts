import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { ProjectRenamePayloadSchema, ProjectRenameResultSchema } from '@kine/schema';
import { projects } from '../../app/schema';
import { kineError } from '../../errors';
import { openProjectDb, PROJECT_DB_FILE } from '../../project/db';
import { LOCK_REL } from '../../project/lock';
import * as projectSchema from '../../project/schema';
import { defineCommand } from '../define';

/** `project.rename` changes the display name only; folder and slug are fixed at creation (10 §2). */
export const command = defineCommand({
  type: 'project.rename',
  payload: ProjectRenamePayloadSchema,
  result: ProjectRenameResultSchema,
  stream: 'app',
  handle(ctx, payload) {
    const { engine } = ctx;
    const { orm } = engine.get('appDb');
    const row = orm.select().from(projects).where(eq(projects.id, payload.id)).get();
    if (row === undefined) throw kineError('invalid_request', `unknown film ${payload.id}`, { at: ctx.now });
    const name = payload.name.trim();
    const service = engine.get('projects');
    const open = service.current(payload.id);
    if (open !== undefined) {
      if (!open.readOnly) {
        open.tx((tx) =>
          tx.orm.update(projectSchema.project).set({ name, updatedAt: ctx.now }).where(eq(projectSchema.project.id, payload.id)).run(),
        );
      }
    } else if (existsSync(join(row.absPath, PROJECT_DB_FILE)) && !existsSync(join(row.absPath, LOCK_REL))) {
      // Closed and unlocked: keep project.db's own copy of the name in step with the registry.
      const db = openProjectDb(row.absPath, {
        migrationsFolder: join(engine.paths.migrations, 'project'),
        nativeBinding: engine.boot.nativeBinding,
      });
      try {
        if (!db.readOnly) db.sqlite.prepare('UPDATE project SET name = ?, updated_at = ?').run(name, ctx.now);
      } finally {
        db.close();
      }
    }
    orm.update(projects).set({ name }).where(eq(projects.id, payload.id)).run();
    return { id: payload.id, name };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
