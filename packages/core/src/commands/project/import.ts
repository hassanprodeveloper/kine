// project.import (DL-96, 10 §10): the engine asks the host for the folder, the project service validates and registers it.
import { ProjectImportPayloadSchema, ProjectImportResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.import',
  payload: ProjectImportPayloadSchema,
  result: ProjectImportResultSchema,
  stream: 'app',
  async handle(ctx) {
    const { path } = await ctx.engine.get('hostRpc').call('dialog.openDirectory', {});
    if (path === null) return { projectId: null };
    return { projectId: ctx.engine.get('projects').importFilm(path).id };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
