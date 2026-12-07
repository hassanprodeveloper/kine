// lessons.list (DL-100): this film's lessons with their scope and counters, newest first.
import { LessonItemSchema, LessonsListPayloadSchema, LessonsListResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

interface Row {
  id: string; text: string; status: string; category: string; scope_kind: string; scope_id: string | null;
  model_id: string | null; card_kind: string | null; evidence_count: number; applied_count: number;
  regress_count: number; created_at: number; updated_at: number; last_applied_at: number | null;
}

export const query = defineQuery({
  type: 'lessons.list',
  payload: LessonsListPayloadSchema,
  result: LessonsListResultSchema,
  stream: 'project',
  handle(ctx, { status }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sql = `SELECT * FROM lesson ${status === undefined ? '' : 'WHERE status = ?'} ORDER BY created_at DESC, id DESC`;
    const rows = open.db.sqlite.prepare(sql).all(...(status === undefined ? [] : [status])) as Row[];
    const settings = JSON.parse((open.db.sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined)?.s ?? '{}') as { lessons?: { useAppLessons?: boolean } };
    const evidence = open.db.sqlite.prepare(
      'SELECT i.lesson_id AS lid, i.take_id AS tid FROM issue i JOIN take t ON t.id = i.take_id WHERE i.lesson_id IS NOT NULL GROUP BY i.lesson_id, i.take_id ORDER BY MIN(t.created_at), i.take_id',
    ).all() as { lid: string; tid: string }[];
    const takesOf = new Map<string, string[]>();
    for (const e of evidence) takesOf.set(e.lid, [...(takesOf.get(e.lid) ?? []), e.tid]);
    return {
      useAppLessons: settings.lessons?.useAppLessons === true,
      lessons: rows.map((r) =>
        LessonItemSchema.parse({
        id: r.id, text: r.text, status: r.status, category: r.category, scopeKind: r.scope_kind, scopeId: r.scope_id,
        modelId: r.model_id, cardKind: r.card_kind, evidenceCount: r.evidence_count, appliedCount: r.applied_count,
        regressCount: r.regress_count, createdAt: r.created_at, updatedAt: r.updated_at, lastAppliedAt: r.last_applied_at, evidenceTakeIds: takesOf.get(r.id) ?? [],
        }),
      ),
    };
  },
});
