// take.issues (03 §4, DL-99): the issues reported or found on one take, newest first.
import { IssueSchema, TakeIssuesPayloadSchema, TakeIssuesResultSchema, type Issue } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

interface Row {
  id: string; take_id: string; card_kind: string; model_id: string | null; subject_ids_json: string;
  category: string | null; severity: string | null; description: string | null; fix_instruction: string | null;
  likely_cause: string | null; source: string; note: string | null; pin_json: string | null;
  resolved_by_take_id: string | null; lesson_id: string | null; created_at: number;
}

export const query = defineQuery({
  type: 'take.issues',
  payload: TakeIssuesPayloadSchema,
  result: TakeIssuesResultSchema,
  stream: 'project',
  handle(ctx, { takeId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const db = open.db.sqlite;
    if (db.prepare('SELECT 1 FROM take WHERE id = ? AND deleted_at IS NULL').get(takeId) === undefined) {
      throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    }
    const rows = db.prepare('SELECT * FROM issue WHERE take_id = ? ORDER BY created_at DESC, id DESC').all(takeId) as Row[];
    const issues: Issue[] = rows.map((r) =>
      IssueSchema.parse({
        id: r.id, takeId: r.take_id, cardKind: r.card_kind, modelId: r.model_id,
        subjectIds: JSON.parse(r.subject_ids_json) as unknown,
        category: r.category, severity: r.severity, description: r.description, fixInstruction: r.fix_instruction,
        likelyCause: r.likely_cause, source: r.source, note: r.note,
        pin: r.pin_json === null ? null : (JSON.parse(r.pin_json) as unknown),
        resolvedByTakeId: r.resolved_by_take_id, lessonId: r.lesson_id, createdAt: r.created_at,
      }),
    );
    return { issues };
  },
});
