import { ProjectClosePayloadSchema, ProjectCloseResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.close',
  payload: ProjectClosePayloadSchema,
  result: ProjectCloseResultSchema,
  stream: 'app',
  handle(ctx, payload) {
    ctx.engine.get('projects').close(payload.id);
    return { id: payload.id };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
