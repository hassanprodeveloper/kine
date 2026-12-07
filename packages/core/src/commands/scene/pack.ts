// scene.pack (V8-T10, DL-119, DL-105, DL-113): merges the groups the user saw in `scene.packPreview` into multi-cut shots. Refuses when the
// groups differ from a fresh preview (`pack_changed:`) or a member has a take (`has_takes:`); nothing generates, nothing spends.
import { ScenePackPayloadSchema, ScenePackResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { applyPack } from '../../pack/apply';
import { packPreview } from '../../pack/preview';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.pack',
  payload: ScenePackPayloadSchema,
  result: ScenePackResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, groups }) {
    const open = openUnlockedProject(ctx);
    if (ctx.projectId === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void open.events.emit(i, opts) };
    return open.tx((tx) => {
      if (tx.sqlite.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      const multi = groups.filter((g) => g.length > 1);
      for (const id of multi.flat()) {
        const t = tx.sqlite.prepare('SELECT 1 FROM card WHERE shot_id = ? AND deleted_at IS NULL AND take_count > 0').get(id);
        if (t !== undefined) throw kineError('invalid_request', `has_takes: shot ${id} already has a take`, { at: ctx.now });
      }
      const fresh = packPreview(ctx.engine, tx.sqlite, sceneId).groups.filter((g) => g.shotIds.length > 1).map((g) => g.shotIds);
      if (JSON.stringify(fresh) !== JSON.stringify(multi)) throw kineError('invalid_request', 'pack_changed: the shots changed; look at the new packing', { at: ctx.now });
      return applyPack(tx, env, sceneId, multi);
    });
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
