// editor.assemble (E1-T02a, 03 §3 `editor`): on first open (rev 0) builds the editor project from the assembly plan.
import { EditorAssembleCommandPayloadSchema, EditorAssembleCommandResultSchema } from '@kine/schema';
import { planAssembly, readAssemblyRows } from '../../editor/assemble';
import { buildAssembledProject } from '../../editor/build';
import { checkEditorAssets, projectFps, readEditorProject, writeEditorProject } from '../../editor/store';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'editor.assemble',
  payload: EditorAssembleCommandPayloadSchema,
  result: EditorAssembleCommandResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const stored = readEditorProject(tx.sqlite);
      if (stored.rev !== 0) return { rev: stored.rev, assembled: false };
      const plan = planAssembly(readAssemblyRows(tx.sqlite));
      if (plan.entries.length === 0) return { rev: 0, assembled: false };
      const project = buildAssembledProject(plan, projectFps(tx.sqlite));
      checkEditorAssets(tx.sqlite, project);
      const rev = writeEditorProject(tx.sqlite, project, 0, ctx.now);
      open.events.emit([{ type: 'editor.updated', entityId: ctx.projectId ?? '', data: { rev, origin: 'auto' } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { rev, assembled: true };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
