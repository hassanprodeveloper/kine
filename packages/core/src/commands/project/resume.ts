// project.resume (V13-T13): `scene.resume` for every scene of an open film, in script order. Runs on the app stream so Home can call it.
import { ProjectResumePayloadSchema, ProjectResumeResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { providerPausedFn, resumeAttempts } from '../scene/resume';

export const command = defineCommand({
  type: 'project.resume',
  payload: ProjectResumePayloadSchema,
  result: ProjectResumeResultSchema,
  stream: 'app',
  handle(ctx, { projectId }) {
    const open = ctx.engine.get('projects').current(projectId);
    if (open === undefined) throw kineError('invalid_request', 'Open the film first', { at: ctx.now });
    if (open.readOnly) throw kineError('locked', 'This film is read-only', { at: ctx.now });
    return { resumed: resumeAttempts(open, ctx.now, providerPausedFn(ctx.engine)) };
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'none' } as const;
