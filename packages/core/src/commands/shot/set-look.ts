// shot.setLook (03 §3, DL-115, W2): points one subject of a shot at one of its looks (or clears it) in one transaction. Refused on an
// approved shot and for a subject the scene does not use or a look of another subject. A change invalidates the shot stage.
import { ShotSetLookPayloadSchema, ShotSetLookResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { sceneUsesSubject, setShotLook } from '../../domain/shot-looks';
import { moveStage } from '../../stages/repo';
import { recordInverse } from '../../history/stack';

export const command = defineCommand({
  type: 'shot.setLook',
  payload: ShotSetLookPayloadSchema,
  result: ShotSetLookResultSchema,
  stream: 'project',
  handle(ctx, { shotId, subjectId, lookId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const shot = tx.sqlite.prepare('SELECT scene_id AS sceneId, status, approved_at AS approvedAt FROM shot WHERE id = ?').get(shotId) as
        | { sceneId: string; status: string; approvedAt: number | null }
        | undefined;
      if (shot === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      if (shot.approvedAt !== null) throw kineError('locked', 'Unapprove the shot first', { at: ctx.now });
      if (!sceneUsesSubject(tx.sqlite, shot.sceneId, subjectId)) throw kineError('invalid_request', `subject ${subjectId} is not used by the shot's scene`, { at: ctx.now });
      if (lookId !== null && tx.sqlite.prepare('SELECT 1 FROM look WHERE id = ? AND subject_id = ?').get(lookId, subjectId) === undefined) {
        throw kineError('invalid_request', `look ${lookId} is not a look of subject ${subjectId}`, { at: ctx.now });
      }
      const previous = setShotLook(tx.sqlite, shotId, subjectId, lookId);
      if (previous === lookId) return { shotId, subjectId, lookId };

      recordInverse(
        open,
        'shot.setLook',
        { type: 'shot.setLook', payload: { shotId, subjectId, lookId: previous } },
        { type: 'shot.setLook', payload: { shotId, subjectId, lookId } },
      );
      const emitOpts = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      open.events.emit([{ type: 'shot.upserted', entityId: shotId, data: { status: shot.status } }], emitOpts);
      if (ctx.projectId !== undefined) {
        const rec = tx.sqlite.prepare("SELECT status FROM stage_record WHERE subject_type = 'shot' AND subject_id = ? AND stage = 'shot'").get(shotId) as { status: string } | undefined;
        if (rec !== undefined && ['draft', 'awaiting_confirmation', 'confirmed'].includes(rec.status)) {
          const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitOpts) };
          moveStage(tx.orm, env, { subjectType: 'shot', subjectId: shotId, stage: 'shot', status: 'needs_review', reason: 'invalidated', eventReason: 'invalidated' });
        }
      }
      return { shotId, subjectId, lookId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
