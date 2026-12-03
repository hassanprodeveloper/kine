// lesson.update (DL-100 (2)): edit the text in place; the id stays, the word cap is the payload schema's (LessonTextSchema).
import { LessonResultSchema, LessonUpdatePayloadSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { emitLessonUpserted } from './transition';

export const command = defineCommand({
  type: 'lesson.update',
  payload: LessonUpdatePayloadSchema,
  result: LessonResultSchema,
  stream: 'project',
  handle(ctx, { lessonId, text }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const r = tx.sqlite.prepare('UPDATE lesson SET text = ?, updated_at = ? WHERE id = ?').run(text, ctx.now, lessonId);
      if (r.changes === 0) throw kineError('invalid_request', `unknown lesson ${lessonId}`, { at: ctx.now });
      emitLessonUpserted(open, ctx, lessonId, { text, updated_at: ctx.now });
      return { lessonId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
