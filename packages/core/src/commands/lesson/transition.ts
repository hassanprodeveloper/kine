// Shared by the lesson commands (DL-100 (2)): move one lesson between statuses, or reject an invalid move.
import type { EventMap } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';
import type { OpenProject } from '../../project/service';

type LessonUpsertedPatch = EventMap['lesson.upserted'];
export type LessonStatus = 'proposed' | 'approved' | 'dismissed' | 'retired';

/** Sets `status` (and `updated_at`) when the lesson is currently one of `from`; returns the lesson id. */
export function transitionLesson(ctx: HandlerCtx, lessonId: string, from: readonly LessonStatus[], to: LessonStatus): { lessonId: string } {
  const open = openUnlockedProject(ctx);
  return open.tx((tx) => {
    const row = tx.sqlite.prepare('SELECT status FROM lesson WHERE id = ?').get(lessonId) as { status: LessonStatus } | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown lesson ${lessonId}`, { at: ctx.now });
    if (!from.includes(row.status)) throw kineError('invalid_request', `lesson ${lessonId} is ${row.status}, not ${from.join(' or ')}`, { at: ctx.now });
    tx.sqlite.prepare('UPDATE lesson SET status = ?, updated_at = ? WHERE id = ?').run(to, ctx.now, lessonId);
    emitLessonUpserted(open, ctx, lessonId, { status: to, updated_at: ctx.now });
    return { lessonId };
  });
}
export { defineCommand };

/** One `lesson.upserted` with the changed row fields (V13-T04); `ctx` carries the command and client ids. */
export function emitLessonUpserted(
  open: Pick<OpenProject, 'events'>,
  ctx: Pick<HandlerCtx, 'commandId' | 'client'>,
  lessonId: string,
  data: LessonUpsertedPatch,
): void {
  open.events.emit([{ type: 'lesson.upserted' as const, entityId: lessonId, data }], {
    ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
    clientId: ctx.client.id,
  });
}
