import { ProjectCreatePayloadSchema, ProjectCreateResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.create',
  payload: ProjectCreatePayloadSchema,
  result: ProjectCreateResultSchema,
  stream: 'app',
  handle(ctx, payload) {
    const { engine } = ctx;
    const root = payload.root ?? engine.get('settings').get('projectsRoot') ?? engine.paths.projectsRoot;
    return engine.get('projects').create({ name: payload.name, root });
  },
});
