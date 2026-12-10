// editor.sync (E2-T03a, 03 §3 `editor`, A-E2-8): reconciles the stored editor project with the film in one transaction.
import { EditorSyncCommandPayloadSchema, EditorSyncCommandResultSchema } from '@kine/schema';
import { planAssembly, readAssemblyRows } from '../../editor/assemble';
import { rebuildDiff, reconcile } from '../../editor/reconcile';
import { checkEditorAssets, projectFps, readEditorProject, writeEditorProject } from '../../editor/store';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'editor.sync',
  payload: EditorSyncCommandPayloadSchema,
  result: EditorSyncCommandResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const stored = readEditorProject(tx.sqlite);
      if (stored.rev === 0) return { rev: 0, changed: false, changes: [], offers: [] };
      const plan = planAssembly(readAssemblyRows(tx.sqlite));
      const fps = projectFps(tx.sqlite);
      const out = payload.rebuild
        ? { ...rebuildDiff(stored.project, plan, fps), offers: [] }
        : reconcile({ project: stored.project, plan, fps, accept: payload.accept });
      const { changes, offers } = out;
      if (payload.dryRun || changes.length === 0) return { rev: stored.rev, changed: false, changes, offers };
      checkEditorAssets(tx.sqlite, out.project);
      const rev = writeEditorProject(tx.sqlite, out.project, stored.rev, ctx.now);
      const origin = payload.rebuild || payload.accept.length > 0 ? 'user' : 'auto';
      open.events.emit([{ type: 'editor.updated', entityId: ctx.projectId ?? '', data: { rev, origin } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { rev, changed: true, changes, offers };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
