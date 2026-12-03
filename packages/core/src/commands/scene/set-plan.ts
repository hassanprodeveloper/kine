// scene.setPlan (V6-T02): writes the scene plan by hand. `scene:plan` → awaiting_confirmation (V6-T04 confirms); a confirmed plan that is replaced
// makes the scene's shots with results `needs_review`. Starts nothing, spends nothing.
import { SceneSetPlanPayloadSchema, SceneSetPlanResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { writePlan } from '../../scene/plan';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.setPlan',
  payload: SceneSetPlanPayloadSchema,
  result: SceneSetPlanResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, plan }) {
    const open = openUnlockedProject(ctx);
    if (ctx.projectId === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void open.events.emit(i, opts) };
    return open.tx((tx) => {
      writePlan(tx, env, sceneId, plan);
      return { sceneId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
