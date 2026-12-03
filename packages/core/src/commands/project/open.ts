import { eq } from 'drizzle-orm';
import { ProjectOpenPayloadSchema, ProjectOpenResultSchema } from '@kine/schema';
import { projects } from '../../app/schema';
import { project as projectTable } from '../../project/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.open',
  payload: ProjectOpenPayloadSchema,
  result: ProjectOpenResultSchema,
  stream: 'app',
  handle(ctx, payload) {
    const opened = ctx.engine.get('projects').open(payload.id, { takeOver: payload.takeOver });
    // The registry is authoritative for the display name (a rename can happen while project.db is locked or read-only).
    const regName = ctx.engine.get('appDb').orm.select().from(projects).where(eq(projects.id, opened.id)).get()?.name;
    if (regName !== undefined && !opened.readOnly) {
      opened.tx((tx) => {
        const own = tx.orm.select().from(projectTable).get();
        if (own !== undefined && own.name !== regName) {
          tx.orm.update(projectTable).set({ name: regName, updatedAt: ctx.now }).where(eq(projectTable.id, opened.id)).run();
        }
      });
    }
    return { id: opened.id, readOnly: opened.readOnly };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
