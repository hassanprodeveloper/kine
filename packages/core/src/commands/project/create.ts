import { ProjectCreatePayloadSchema, ProjectCreateResultSchema } from '@kine/schema';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'project.create',
  payload: ProjectCreatePayloadSchema,
  result: ProjectCreateResultSchema,
  stream: 'app',
  handle(ctx, payload) {
    const { engine } = ctx;
    // DL-95: the fixed films root only.
    const root = engine.paths.projectsRoot;
    return engine.get('projects').create({ name: payload.name, root, brief: payload.brief, defaultVideoModel: payload.defaultVideoModel, preferences: payload.preferences, ...(payload.videoType === undefined ? {} : { videoType: payload.videoType }) });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
