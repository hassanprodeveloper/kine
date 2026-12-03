// scene.confirmPlan (V6-T04): `scene:plan` `awaiting_confirmation` → `confirmed`. Refused `no_plan:` without a plan; an already confirmed plan
// writes nothing and emits nothing. Starts nothing, spends nothing; the human's confirmation unblocks Generate videos.
import { SceneConfirmPlanPayloadSchema, SceneConfirmPlanResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { readPlanStage } from '../../scene/plan';
import { moveStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.confirmPlan',
  payload: SceneConfirmPlanPayloadSchema,
  result: SceneConfirmPlanResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    if (ctx.projectId === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void open.events.emit(i, opts) };
    return open.tx((tx) => {
      if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const status = readPlanStage(tx.sqlite, sceneId);
      const hasPlan = (tx.sqlite.prepare('SELECT plan_json AS j FROM scene WHERE id = ?').get(sceneId) as { j: string | null }).j !== null;
      if (status === null || !hasPlan) throw kineError('invalid_request', 'no_plan: write the scene plan first', { at: ctx.now });
      if (status === 'confirmed') return { sceneId };
      moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'plan', status: 'confirmed', eventReason: 'user' });
      return { sceneId };
    });
  },
});

export const meta = { riskClass: 'lock', requiresApproval: true, reversible: true, spend: 'none' } as const;
