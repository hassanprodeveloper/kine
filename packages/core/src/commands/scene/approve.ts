// scene.approve (W19, C13, A-6): approval belongs to one scene and is reopenable with `scene.reopen` (DL-107). Writes
// `scene.approved_at` and freezes each `scene_subject.look_id` to the look used. It starts no job, attempt or LLM run.
// A repeat answers `already_approved`; after a reopen `approved_at` is NULL, so it approves again and changes and announces nothing.
import { SceneApprovePayloadSchema, SceneApproveResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { syncSequences } from '../../domain/sequences';
import { lookUsed } from '../../domain/look-used';
import { moveStage, recomputeScenesStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'scene.approve',
  payload: SceneApprovePayloadSchema,
  result: SceneApproveResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const settle = (): void => {
        if (ctx.projectId === undefined) return;
        const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitCtx) };
        moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sceneId, stage: 'scene', status: 'confirmed', eventReason: 'user' });
        recomputeScenesStage(tx.orm, env, 'user');
        const seqEvents = syncSequences(tx.sqlite);
        if (seqEvents.length > 0) open.events.emit(seqEvents, emitCtx);
      };
      const scene = tx.sqlite.prepare('SELECT approved_at AS a FROM scene WHERE id = ?').get(sceneId) as { a: number | null } | undefined;
      if (scene === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
      if (scene.a !== null) {
        settle();
        return { id: sceneId, outcome: 'already_approved' as const };
      }
      // The location is frozen like a character: give it a scene_subject row so its look is recorded and counted as used.
      tx.sqlite
        .prepare('INSERT OR IGNORE INTO scene_subject (scene_id, subject_id) SELECT id, location_subject_id FROM scene WHERE id = ? AND location_subject_id IS NOT NULL')
        .run(sceneId);
      const subjects = tx.sqlite.prepare('SELECT subject_id AS s FROM scene_subject WHERE scene_id = ? AND look_id IS NULL').all(sceneId) as { s: string }[];
      const freeze = tx.sqlite.prepare('UPDATE scene_subject SET look_id = ? WHERE scene_id = ? AND subject_id = ?');
      for (const { s } of subjects) {
        const used = lookUsed(tx.sqlite, s, null);
        if (used !== null) freeze.run(used.lookId, sceneId, s);
      }
      tx.sqlite.prepare('UPDATE scene SET approved_at = ? WHERE id = ?').run(ctx.now, sceneId);
      open.events.emit([{ type: 'scene.upserted', entityId: sceneId, data: { approved_at: ctx.now } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      settle();
      return { id: sceneId, outcome: 'approved' as const };
    });
  },
});

export const meta = { riskClass: 'lock', requiresApproval: true, reversible: true, spend: 'none' } as const;
