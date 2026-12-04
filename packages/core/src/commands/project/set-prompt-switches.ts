// project.setPromptSwitches (V10-T06): merges the given flags into settings_json.promptSwitches; an omitted flag keeps its value.
// Redoes nothing: no job, no attempt. The prompt formatter reads it on the next preview or Generate.
import { ProjectSetPromptSwitchesPayloadSchema, ProjectSetPromptSwitchesResultSchema, parsePromptSwitches } from '@kine/schema';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'project.setPromptSwitches',
  payload: ProjectSetPromptSwitchesPayloadSchema,
  result: ProjectSetPromptSwitchesResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT id, settings_json AS s FROM project').get() as { id: string; s: string };
      const current = JSON.parse(row.s) as Record<string, unknown>;
      const merged = { ...parsePromptSwitches(current), ...payload };
      const promptSwitches = { ownershipSentences: merged.ownershipSentences, constantsBlock: merged.constantsBlock };
      const settings = { ...current, promptSwitches };
      tx.sqlite.prepare('UPDATE project SET settings_json = ?, updated_at = ?').run(JSON.stringify(settings), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { settings } }], emitCtx);
      return { promptSwitches };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
