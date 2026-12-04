// project.setDraftDefault (V4-T08, DL-V4-T09): the project default for "Draft first"; writes settings_json.draftDefault.
// Redoes nothing: no job, no attempt. card.generate and shots.generateDrafts read it on the next call.
import { ProjectSetDraftDefaultPayloadSchema, ProjectSetDraftDefaultResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'project.setDraftDefault',
  payload: ProjectSetDraftDefaultPayloadSchema,
  result: ProjectSetDraftDefaultResultSchema,
  stream: 'project',
  handle(ctx, { draftFirst }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id, settings_json AS s FROM project').get() as { id: string; s: string };
      const settings = { ...(JSON.parse(row.s) as Record<string, unknown>), draftDefault: draftFirst };
      tx.sqlite.prepare('UPDATE project SET settings_json = ?, updated_at = ?').run(JSON.stringify(settings), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { settings } }], emitCtx);
      return {};
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
