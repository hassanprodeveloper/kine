// project.locate (DL-96, 10 §10): the engine asks the host for the folder, the project service validates and registers it.
import { ProjectLocatePayloadSchema, ProjectLocateResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.locate',
  payload: ProjectLocatePayloadSchema,
  result: ProjectLocateResultSchema,
  stream: 'app',
  async handle(ctx, payload) {
    const { path } = await ctx.engine.get('hostRpc').call('dialog.openDirectory', {});
    if (path === null) return { ok: false };
    ctx.engine.get('projects').locate(payload.projectId, path);
    return { ok: true };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
