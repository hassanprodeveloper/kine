// scene.reopenPlan (V6-T04, DL-107 pattern): `confirmed → awaiting_confirmation`. Bumps the plan row's `reopen_count` / `reopened_at` and marks the
// scene's shots with results `needs_review`. Takes and files stay; nothing starts and nothing spends.
import { SceneReopenPlanPayloadSchema, SceneReopenPlanResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { readPlanStage } from '../../scene/plan';
import { invalidateDownstream } from '../../stages/invalidate';
import { moveStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.reopenPlan',
  payload: SceneReopenPlanPayloadSchema,
  result: SceneReopenPlanResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    if (ctx.projectId === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void open.events.emit(i, opts) };
    return open.tx((tx) => {
      if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      if (readPlanStage(tx.sqlite, sceneId) !== 'confirmed') throw kineError('invalid_request', 'not_confirmed: only a confirmed plan can be reopened', { at: ctx.now });
      moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'plan', status: 'awaiting_confirmation', eventReason: 'reopened', reopen: true });
      const invalidatedCount = invalidateDownstream(tx.orm, env, { subjectType: 'scene', stage: 'plan' }, sceneId, 'reopened');
      return { sceneId, invalidatedCount };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
