// scene.setSoundPlan (V12-T01, 03 §3): writes the sound plan by hand. Allowed on an approved scene. Emits `scene.upserted` only; no stage row, no invalidation.
import { SceneSetSoundPlanPayloadSchema, SceneSetSoundPlanResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { writeSoundPlan } from '../../scene/sound-plan';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.setSoundPlan',
  payload: SceneSetSoundPlanPayloadSchema,
  result: SceneSetSoundPlanResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, plan }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const shots = new Set((tx.sqlite.prepare('SELECT id FROM shot WHERE scene_id = ?').all(sceneId) as { id: string }[]).map((r) => r.id));
      const named = [...plan.entries.map((e) => e.shotId), ...plan.silences.map((s) => s.shotId), ...plan.transitions.flatMap((t) => [t.fromShotId, t.toShotId])];
      const bad = named.find((id) => !shots.has(id));
      if (bad !== undefined) throw kineError('invalid_request', `unknown_shot: ${bad} is not a shot of scene ${sceneId}`, { at: ctx.now });
      writeSoundPlan(tx, sceneId, plan);
      const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: {} }], opts);
      return { sceneId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
