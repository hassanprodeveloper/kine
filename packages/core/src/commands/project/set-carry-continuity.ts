// project.setCarryContinuity (V8-T04, DL-119): the project switch for the continuity block; writes settings_json.carryContinuity (absent = on).
import { ProjectSetCarryContinuityPayloadSchema, ProjectSetCarryContinuityResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'project.setCarryContinuity',
  payload: ProjectSetCarryContinuityPayloadSchema,
  result: ProjectSetCarryContinuityResultSchema,
  stream: 'project',
  handle(ctx, { on }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id, settings_json AS s FROM project').get() as { id: string; s: string };
      const settings = { ...(JSON.parse(row.s) as Record<string, unknown>), carryContinuity: on };
      tx.sqlite.prepare('UPDATE project SET settings_json = ?, updated_at = ?').run(JSON.stringify(settings), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { settings } }], emitCtx);
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
