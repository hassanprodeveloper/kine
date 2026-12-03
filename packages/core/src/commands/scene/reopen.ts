// scene.reopen (DL-107, 04 §7): `approved → reopened`. Clears `scene.approved_at` (status back to draft, `locked` refusals lift), bumps the scene's
// stage record (`reopen_count`, `reopened_at`) and marks every downstream stage `needs_review` through the invalidation engine. Takes, finals and
// files stay; nothing starts and nothing spends. Re-approval is `scene.approve`.
import { sql } from 'drizzle-orm';
import { SceneReopenPayloadSchema, SceneReopenResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { stageRecord } from '../../project/schema';
import { invalidateForScene } from '../../stages/invalidate';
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
      let invalidatedCount = 0;
      if (projectId !== undefined) {
        tx.orm
          .update(stageRecord)
          .set({ status: 'draft', reason: 'reopened', reopenedAt: new Date(ctx.now).toISOString(), reopenCount: sql`${stageRecord.reopenCount} + 1`, updatedAt: ctx.now })
          .where(sql`${stageRecord.projectId} = ${projectId} AND ${stageRecord.subjectType} = 'scene' AND ${stageRecord.subjectId} = ${sceneId} AND ${stageRecord.stage} = 'scene'`)
          .run();
        invalidatedCount = invalidateForScene(tx.orm, { projectId, now: ctx.now, emit: (i) => open.events.emit(i, opts) }, sceneId);
      }
      open.events.emit(
        [{ type: 'scene.reopened', entityId: sceneId, data: { projectId: projectId ?? '', sceneId, invalidatedCount, ...(reason !== undefined ? { reason } : {}) } }],
        opts,
      );
      return { id: sceneId, invalidatedCount };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
