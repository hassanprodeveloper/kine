// subject.delete (03 §3, Q-2-13): soft delete. Rejected with `locked` ("Used by N shots") while any `shot_look` row
// references the subject; otherwise sets `deleted_at` and emits `subject.removed` and `node.removed` for the sheet node (Q-2-69). Folders are never deleted (10 §1).
import { SubjectDeletePayloadSchema, SubjectDeleteResultSchema } from '@kine/schema';
import { approvedScenesUsing, subjectUsage } from '../../domain/subjects';
import { kineError } from '../../errors';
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
      return { subjectId };
    });
  },
});

export const meta = { riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' } as const;
