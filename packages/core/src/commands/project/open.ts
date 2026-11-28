import { ProjectOpenPayloadSchema, ProjectOpenResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.open',
  payload: ProjectOpenPayloadSchema,
  result: ProjectOpenResultSchema,
  stream: 'app',
  handle(ctx, payload) {
    const opened = ctx.engine.get('projects').open(payload.id, { takeOver: payload.takeOver });
    return { id: opened.id, readOnly: opened.readOnly };
  },
});
