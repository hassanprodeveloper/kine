import { SkillSelectionPayloadSchema, SkillSelectionResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { HOME_STEP, readProjectSelection } from '../skills/selection';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'skill.selection',
  payload: SkillSelectionPayloadSchema,
  result: SkillSelectionResultSchema,
  stream: 'app',
  handle(ctx, { projectId, targetId, stepId }) {
    if (projectId === undefined) {
      if (stepId !== HOME_STEP) throw kineError('invalid_request', 'Only Home Refine has an app-level selection', { at: ctx.now });
      return { names: [...ctx.engine.get('settings').get('skills.selection.studio.refinePrompt')] };
    }
    const open = ctx.engine.get('projects').current(projectId);
    if (open === undefined || targetId === undefined) throw kineError('invalid_request', 'project is not open or targetId is missing', { at: ctx.now });
    return { names: readProjectSelection(open.db, targetId, stepId) };
  },
});
