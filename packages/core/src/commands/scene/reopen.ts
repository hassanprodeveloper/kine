// scene.reopen (DL-107, 04 §7): `approved → reopened`. Clears `scene.approved_at` (status back to draft, `locked` refusals lift), bumps the scene's
// stage record (`reopen_count`, `reopened_at`) and marks every downstream stage `needs_review` through the invalidation engine. Takes, finals and
// files stay; nothing starts and nothing spends. Re-approval is `scene.approve`.
import { SceneReopenPayloadSchema, SceneReopenResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { syncSequences } from '../../domain/sequences';
import { invalidateForScene } from '../../stages/invalidate';
import { moveStage, recomputeScenesStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.reopen',
  payload: SceneReopenPayloadSchema,
  result: SceneReopenResultSchema,
  stream: 'project',
  handle(ctx, { sceneId, reason }) {
    const open = openUnlockedProject(ctx);
    const opts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT approved_at AS a FROM scene WHERE id = ?').get(sceneId) as { a: number | null } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      if (row.a === null) throw kineError('invalid_request', 'not_approved: only an approved scene can be reopened', { at: ctx.now });
      tx.sqlite.prepare('UPDATE scene SET approved_at = NULL WHERE id = ?').run(sceneId);
      open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: { approved_at: null } }], opts);
      const projectId = ctx.projectId;
      const held: Parameters<typeof open.events.emit>[0] = []; // `scene.reopened` goes out before the stage events it caused
      let invalidatedCount = 0;
      if (projectId !== undefined) {
        const env = { projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void held.push(...i) };
        moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'scene', status: 'draft', eventReason: 'reopened', reopen: true });
        invalidatedCount = invalidateForScene(tx.orm, env, sceneId, 'reopened');
        recomputeScenesStage(tx.orm, env, 'user');
      }
      open.events.emit(
        [{ type: 'scene.reopened', entityId: sceneId, data: { projectId: projectId ?? '', sceneId, invalidatedCount, ...(reason !== undefined ? { reason } : {}) } }],
        opts,
      );
      if (held.length > 0) open.events.emit(held, opts);
      const seqEvents = syncSequences(tx.sqlite);
      if (seqEvents.length > 0) open.events.emit(seqEvents, opts);
      return { id: sceneId, invalidatedCount };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
