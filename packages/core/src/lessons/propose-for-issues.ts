// DL-100 (2), (3): after issues are stored, run the promotion rule and let `lesson.propose` write the rule. At most one lesson
// per category + scope: an existing proposed or approved one gains evidence (and may get a merged sentence), never a duplicate.
import { ulid } from 'ulid';
import type { IssueCategory, LikelyCause } from '@kine/schema';
import { KineErrorException } from '../errors';
import type { HandlerCtx } from '../commands/define';
import { LESSON_PROPOSE_STEP_ID, type LessonProposeInput } from '../llm/steps/lesson-propose';
import type { OpenProject } from '../project/service';
import type { LessonProposeOutput } from '@kine/schema';
import { emitLessonUpserted } from '../commands/lesson/transition';
import { groupIssues, type GroupableIssue, type IssueGroup } from './promote';

interface Row {
  id: string; take_id: string; node_id: string; card_kind: string; model_id: string | null; subject_ids_json: string; look_id: string | null;
  category: IssueCategory | null; likely_cause: LikelyCause | null; description: string | null; fix_instruction: string | null; lesson_id: string | null;
}
interface LessonRow { id: string; text: string; evidence_count: number }

/** Proposes lessons for the groups the given issues belong to. `force` (Remember) skips the ≥ 2 takes rule. Returns the lesson ids written. */
export async function proposeLessons(ctx: HandlerCtx, open: OpenProject, issueIds: readonly string[], force: boolean): Promise<string[]> {
  const sqlite = open.db.sqlite;
  const rows = sqlite
    .prepare(
      `SELECT i.id, i.take_id, c.node_id, i.card_kind, i.model_id, i.subject_ids_json, c.look_id, i.category, i.likely_cause, i.description, i.fix_instruction, i.lesson_id
       FROM issue i JOIN take t ON t.id = i.take_id JOIN card c ON c.id = t.card_id WHERE i.category IS NOT NULL ORDER BY i.created_at, i.id`,
    )
    .all() as Row[];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const groupable: GroupableIssue[] = rows.map((r) => ({
    id: r.id, takeId: r.take_id, category: r.category, likelyCause: r.likely_cause, lookId: r.look_id,
    subjectIds: JSON.parse(r.subject_ids_json) as string[], modelId: r.model_id, cardKind: r.card_kind, lessonId: r.lesson_id,
  }));
  const wanted = new Set(issueIds);
  const targets = groupIssues(groupable).filter(
    (g) => g.issues.some((i) => wanted.has(i.id)) && (force || (g.candidate && g.issues.some((i) => i.lessonId === null))),
  );

  const written: string[] = [];
  for (const g of targets) {
    const id = await propose(ctx, open, g, byId);
    if (id !== null) written.push(id);
  }
  return written;
}

async function propose(ctx: HandlerCtx, open: OpenProject, g: IssueGroup, byId: Map<string, Row>): Promise<string | null> {
  const sqlite = open.db.sqlite;
  const existing = sqlite
    .prepare(
      "SELECT id, text, evidence_count FROM lesson WHERE category = ? AND scope_kind = ? AND scope_id IS ? AND card_kind IS ? AND status IN ('proposed','approved') ORDER BY created_at, id LIMIT 1",
    )
    .get(g.category, g.scopeKind, g.scopeId, g.cardKind) as LessonRow | undefined;
  const last = byId.get(g.issues[g.issues.length - 1]!.id)!;
  const input: LessonProposeInput = {
    nodeId: last.node_id,
    category: g.category,
    scope: { kind: g.scopeKind, id: g.scopeId, modelId: g.modelId, cardKind: g.cardKind },
    issues: g.issues.map((i) => {
      const r = byId.get(i.id)!;
      return { description: r.description, fixInstruction: r.fix_instruction, likelyCause: r.likely_cause, cardKind: r.card_kind };
    }),
    existing: existing === undefined ? null : { id: existing.id, text: existing.text },
  };
  const result = await ctx.engine.get('llmRunner').runStep(
    { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
    { stepId: LESSON_PROPOSE_STEP_ID, nodeId: input.nodeId, input },
  );
  if (!result.ok) throw new KineErrorException(result.error);
  const out = result.output as LessonProposeOutput;
  if (existing === undefined && out.lesson === null) return null;

  return open.tx((tx) => {
    let lessonId: string;
    if (existing === undefined) {
      lessonId = ulid();
      tx.sqlite
        .prepare(
          "INSERT INTO lesson (id, take_id, text, status, category, scope_kind, scope_id, model_id, card_kind, evidence_count, applied_count, regress_count, created_at, updated_at) VALUES (?,?,?,'proposed',?,?,?,?,?,?,0,0,?,?)",
        )
        .run(lessonId, last.take_id, out.lesson, g.category, g.scopeKind, g.scopeId, g.modelId, g.cardKind, g.takeIds.length, ctx.now, ctx.now);
      emitLessonUpserted(open, ctx, lessonId, {
        take_id: last.take_id, text: out.lesson as string, status: 'proposed', category: g.category, scope_kind: g.scopeKind, scope_id: g.scopeId,
        model_id: g.modelId, card_kind: g.cardKind, evidence_count: g.takeIds.length, applied_count: 0, regress_count: 0, created_at: ctx.now, updated_at: ctx.now, last_applied_at: null,
      });
    } else {
      lessonId = existing.id;
      const merged = out.lesson !== null && out.lesson !== existing.text ? out.lesson : existing.text;
      tx.sqlite
        .prepare('UPDATE lesson SET text = ?, evidence_count = ?, updated_at = ? WHERE id = ?')
        .run(merged, Math.max(existing.evidence_count, g.takeIds.length), ctx.now, lessonId);
      emitLessonUpserted(open, ctx, lessonId, { text: merged, evidence_count: Math.max(existing.evidence_count, g.takeIds.length), updated_at: ctx.now });
    }
    const link = tx.sqlite.prepare('UPDATE issue SET lesson_id = ? WHERE id = ? AND lesson_id IS NULL');
    for (const i of g.issues) link.run(lessonId, i.id);
    return lessonId;
  });
}
