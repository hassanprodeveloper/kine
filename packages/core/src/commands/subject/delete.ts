// subject.delete (03 §3, Q-2-13): soft delete. Rejected with `locked` ("Used by N shots") while any `shot_look` row
// references the subject; otherwise sets `deleted_at` and emits `subject.removed` and `node.removed` for the sheet node (Q-2-69). Folders are never deleted (10 §1).
import { SubjectDeletePayloadSchema, SubjectDeleteResultSchema } from '@kine/schema';
import { approvedScenesUsing, subjectUsage } from '../../domain/subjects';
import { kineError } from '../../errors';
import { moveStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'subject.delete',
  payload: SubjectDeletePayloadSchema,
  result: SubjectDeleteResultSchema,
  stream: 'project',
  handle(ctx, { subjectId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const subject = tx.sqlite.prepare('SELECT node_id FROM subject WHERE id = ? AND deleted_at IS NULL').get(subjectId) as { node_id: string } | undefined;
      if (subject === undefined) {
        throw kineError('invalid_request', `unknown subject ${subjectId}`, { at: ctx.now });
      }
      const used = subjectUsage(tx, subjectId);
      if (used > 0) throw kineError('locked', `Used by ${used} ${used === 1 ? 'shot' : 'shots'}`, { at: ctx.now });
      const approved = approvedScenesUsing(tx, subjectId);
      if (approved > 0) {
        throw kineError('locked', `Used by ${approved} approved ${approved === 1 ? 'scene' : 'scenes'}`, { at: ctx.now });
      }
      tx.sqlite.prepare('UPDATE subject SET deleted_at = ? WHERE id = ?').run(ctx.now, subjectId);
      // Soft delete deletes no rows. The shared Elements node stays (DL-70); only a legacy per-subject `sheet` node leaves the canvas (Q-2-69).
      const legacySheet = tx.sqlite.prepare("SELECT 1 AS x FROM node WHERE id = ? AND type = 'sheet'").get(subject.node_id) !== undefined;
      const events = [{ type: 'subject.removed' as const, entityId: subjectId, data: {} }];
      if (legacySheet) events.push({ type: 'node.removed' as never, entityId: subject.node_id, data: {} });
      open.events.emit(events, {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      // V2-T03 / PL-40: scenes that listed the subject (scene_subject or location) go `needs_review`; nothing reruns and nothing spends.
      if (ctx.projectId !== undefined) {
        const scenes = tx.sqlite
          .prepare(
            `SELECT DISTINCT s.id FROM scene s LEFT JOIN scene_subject ss ON ss.scene_id = s.id
             WHERE ss.subject_id = ? OR s.location_subject_id = ? ORDER BY s.id`,
          )
          .all(subjectId, subjectId) as { id: string }[];
        const held: Parameters<typeof open.events.emit>[0] = [];
        const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => void held.push(...i) };
        for (const sc of scenes) {
          const st = tx.sqlite.prepare("SELECT status FROM stage_record WHERE project_id = ? AND subject_type = 'scene' AND subject_id = ? AND stage = 'scene'").get(ctx.projectId, sc.id) as { status: string } | undefined;
          if (st !== undefined && ['draft', 'awaiting_confirmation', 'confirmed'].includes(st.status)) {
            moveStage(tx.orm, env, { subjectType: 'scene', subjectId: sc.id, stage: 'scene', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
          }
        }
        if (held.length > 0) open.events.emit(held, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id });
      }
      return { subjectId };
    });
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
