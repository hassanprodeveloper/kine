// lesson.promoteToApp (PL-51, DL-100 (5)): an approved model-scoped film lesson becomes an app-wide `model_lesson`. Never touches film.md.
import { LessonPromoteToAppPayloadSchema, LessonPromoteToAppResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { promoteModelLesson } from '../../lessons/model-lessons';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'lesson.promoteToApp',
  payload: LessonPromoteToAppPayloadSchema,
  result: LessonPromoteToAppResultSchema,
  stream: 'project',
  handle(ctx, { lessonId }) {
    const open = openUnlockedProject(ctx);
    const row = open.db.sqlite.prepare('SELECT text, status, scope_kind, model_id FROM lesson WHERE id = ?').get(lessonId) as
      | { text: string; status: string; scope_kind: string; model_id: string | null }
      | undefined;
    if (row === undefined) throw kineError('invalid_request', `unknown lesson ${lessonId}`, { at: ctx.now });
    if (row.status !== 'approved') throw kineError('invalid_request', `lesson ${lessonId} is ${row.status}, only an approved lesson can be promoted`, { at: ctx.now });
    if (row.scope_kind !== 'model' || row.model_id === null) throw kineError('invalid_request', `lesson ${lessonId} is not model-scoped`, { at: ctx.now });
    const projectId = (open.db.sqlite.prepare('SELECT id FROM project').get() as { id: string }).id;
    const modelLessonId = promoteModelLesson(ctx.engine.get('appDb'), { projectId, lessonId, modelId: row.model_id, text: row.text }, ctx.now);
    return { modelLessonId };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
