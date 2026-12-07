import { ProjectCreatePayloadSchema, ProjectCreateResultSchema } from '@kine/schema';
import { defineCommand } from '../define';
import { validateBrain } from '../film/set-brain';

export const command = defineCommand({
  type: 'project.create',
  payload: ProjectCreatePayloadSchema,
  result: ProjectCreateResultSchema,
  stream: 'app',
  async handle(ctx, payload) {
    const { engine } = ctx;
    // DL-95: the fixed films root only.
    const root = engine.paths.projectsRoot;
    // DL-134: the same checks as film.setBrain, before anything is created.
    if (payload.brain !== undefined) await validateBrain(engine.get('llmRegistry'), payload.brain, ctx.now);
    return engine.get('projects').create({ name: payload.name, root, brief: payload.brief, defaultVideoModel: payload.defaultVideoModel, preferences: payload.preferences, ...(payload.videoType === undefined ? {} : { videoType: payload.videoType }), ...(payload.brain === undefined ? {} : { brain: payload.brain }) });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
