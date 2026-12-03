import { SkillSelectPayloadSchema, SkillSelectResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { HOME_STEP, writeProjectSelection } from '../../skills/selection';
import { defineCommand } from '../define';

/** `skill.select`: saves a picker's selection at once (11 §5). Project kv, or the Home setting when no project is given. */
export const command = defineCommand({
  type: 'skill.select',
  payload: SkillSelectPayloadSchema,
  result: SkillSelectResultSchema,
  stream: 'app',
  handle(ctx, { projectId, targetId, stepId, names }) {
    const unique = [...new Set(names)];
    if (projectId === undefined) {
      if (stepId !== HOME_STEP || targetId !== undefined) throw kineError('invalid_request', 'Only Home Refine has an app-level selection', { at: ctx.now });
      const { engine } = ctx;
      const settings = engine.get('settings');
      const events = engine.get('appEvents');
      events.transaction(
        (fn) => engine.get('appDb').sqlite.transaction(fn)(),
        () => {
          settings.set('skills.selection.studio.refinePrompt', unique);
          events.emit(
            [{ type: 'settings.updated', entityId: 'settings', data: { changes: { 'skills.selection.studio.refinePrompt': unique } } }],
            ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
          );
        },
      );
      return { names: unique };
    }
    const open = ctx.engine.get('projects').current(projectId);
    if (open === undefined || targetId === undefined) throw kineError('invalid_request', 'No film is open or targetId is missing', { at: ctx.now });
    open.tx((tx) => writeProjectSelection(tx, targetId, stepId, unique));
    return { names: unique };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
