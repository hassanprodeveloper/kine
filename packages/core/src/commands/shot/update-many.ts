// shot.updateMany (DL-93): one catalog video model for every shot of a scene, all-or-nothing in one transaction.
import { ShotUpdateManyPayloadSchema, ShotUpdateManyResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { durationProblem } from './create';
import { catalogVideoManifest } from './update';

export const command = defineCommand({
  type: 'shot.updateMany',
  payload: ShotUpdateManyPayloadSchema,
  result: ShotUpdateManyResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, modelId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const manifest = catalogVideoManifest(ctx, modelId);
      const shots = tx.sqlite.prepare('SELECT id, folder_name AS folder, duration_sec AS d FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(sceneId) as { id: string; folder: string; d: number }[];
      for (const s of shots) {
        const problem = durationProblem(manifest, s.d);
        if (problem !== null) throw kineError('preflight_failed', `${s.folder}: ${problem}`, { at: ctx.now });
      }
      const set = tx.sqlite.prepare('UPDATE shot SET model_id = ? WHERE id = ?');
      for (const s of shots) set.run(modelId, s.id);
      open.events.emit(
        shots.map((s) => ({ type: 'shot.upserted' as const, entityId: s.id, data: { model_id: modelId } })),
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      return { shotIds: shots.map((s) => s.id) };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
