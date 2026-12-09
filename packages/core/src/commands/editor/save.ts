// editor.save (E0-T04, 03 §3 `editor`): replaces the editor project when baseRev is current. Emits editor.updated.
import { EditorSaveCommandPayloadSchema, EditorSaveCommandResultSchema } from '@kine/schema';
import { checkEditorAssets, writeEditorProject } from '../../editor/store';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'editor.save',
  payload: EditorSaveCommandPayloadSchema,
  result: EditorSaveCommandResultSchema,
  stream: 'project',
  handle(ctx, { project, baseRev, origin }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      checkEditorAssets(tx.sqlite, project);
      const rev = writeEditorProject(tx.sqlite, project, baseRev, ctx.now);
      open.events.emit([{ type: 'editor.updated', entityId: ctx.projectId ?? '', data: { rev, origin } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { rev };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
