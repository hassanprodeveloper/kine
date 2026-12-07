// take.review (V9-T02, 08 §7, DL-50): Claude scores a shot video take on the five rubric axes and names each problem as an `issue`
// row (source `review`). Runs only when the user presses Review. Earlier `review` issues of the take stay; the current findings are
// `review.issueIds` of the stored record. No job, attempt or take row is created.
import { join } from 'node:path';
import { ulid } from 'ulid';
import { RUBRIC_TEXT, TakeReviewPayloadSchema, TakeReviewResultSchema, rubricPasses, type Pin, type TakeReviewOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { resolveVideoModelFor } from '../../domain/video-model';
import { TAKE_REVIEW_STEP_ID, type TakeReviewInput } from '../../llm/steps/take-review';
import { shotFormatContext } from '../../prompt/context';
import { afterReviewIssues } from '../../review/lessons';
import { writeReviewRecord } from '../../review/record';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface TakeRow {
  request_json: string; model_id: string | null; card_kind: string; node_id: string; shot_id: string | null; look_id: string | null;
  rel_path: string | null; kind: string | null; duration_ms: number | null; scene_folder: string | null; shot_folder: string | null;
}

export const command = defineCommand({
  type: 'take.review',
  payload: TakeReviewPayloadSchema,
  result: TakeReviewResultSchema,
  stream: 'project',
  async handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const take = sqlite
      .prepare(
        `SELECT t.request_json, t.model_id, c.kind AS card_kind, c.node_id, c.shot_id, c.look_id, a.rel_path, a.kind, a.duration_ms, sc.folder_name AS scene_folder, sh.folder_name AS shot_folder
         FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
         LEFT JOIN shot sh ON sh.id = c.shot_id LEFT JOIN scene sc ON sc.id = sh.scene_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
      )
      .get(takeId) as TakeRow | undefined;
    if (take === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    if (take.card_kind !== 'shot_video' || take.shot_id === null) throw kineError('invalid_request', `not_reviewable: take ${takeId} is not a shot video take`, { at: ctx.now });
    if (take.rel_path === null || take.kind !== 'video') throw kineError('invalid_request', `not_reviewable: take ${takeId} has no finished video`, { at: ctx.now });
    if (take.duration_ms === null) throw kineError('invalid_request', `video ${takeId} has not been probed yet`, { at: ctx.now });
    if (!ctx.engine.has('media')) throw kineError('internal', 'the media service is not available', { at: ctx.now });

    const framesRel = `scenes/${take.scene_folder}/${take.shot_folder}/keyframes/frames/${takeId}`;
    const { frames } = await ctx.engine.get('media').sampleFrames({
      videoAbs: join(open.root, take.rel_path),
      framesDirAbs: join(open.root, framesRel),
      durationMs: take.duration_ms,
    });
    const attachments = frames.map((f) => ({ relPath: `${framesRel}/${String(f.index + 1).padStart(2, '0')}.jpg`, mime: 'image/jpeg', purpose: `frame ${f.index + 1} of ${frames.length} at ${f.timeMs} ms` }));

    const manifest = (take.model_id === null ? undefined : ctx.engine.get('catalog').get(take.model_id)) ?? resolveVideoModelFor(ctx.engine, sqlite, take.model_id);
    const built = shotFormatContext(sqlite, take.shot_id, manifest);
    if (built === null) throw kineError('invalid_request', `unknown shot ${take.shot_id}`, { at: ctx.now });

    // Subjects as `take.reportIssue` fills them: the card's look, else the shot's looks.
    const subjectIds = take.look_id !== null
      ? (sqlite.prepare('SELECT subject_id AS s FROM look WHERE id = ?').all(take.look_id) as { s: string }[]).map((r) => r.s)
      : (sqlite.prepare('SELECT subject_id AS s FROM shot_look WHERE shot_id = ? ORDER BY subject_id').all(take.shot_id) as { s: string }[]).map((r) => r.s);
    const sheets: TakeReviewInput['sheets'] = [];
    for (const sid of subjectIds) {
      const row = sqlite
        .prepare(
          `SELECT s.name, a.rel_path FROM look l JOIN subject s ON s.id = l.subject_id JOIN asset a ON a.id = l.locked_sheet_asset_id
           WHERE l.subject_id = ? AND (? IS NULL OR l.id = ? OR l.id IN (SELECT look_id FROM shot_look WHERE shot_id = ? AND subject_id = l.subject_id))
           ORDER BY l.locked_at DESC LIMIT 1`,
        )
        .get(sid, take.look_id, take.look_id, take.shot_id) as { name: string; rel_path: string } | undefined;
      if (row !== undefined) sheets.push({ subject: row.name, relPath: row.rel_path });
    }

    let sentPrompt = '';
    try {
      const p = (JSON.parse(take.request_json) as { prompt?: unknown }).prompt;
      if (typeof p === 'string') sentPrompt = p;
    } catch { /* an unreadable snapshot reviews without a prompt */ }

    const input: TakeReviewInput = { nodeId: take.node_id, shotSpec: built.spec, cuts: built.cuts, sentPrompt, rubric: RUBRIC_TEXT, attachments, sheets };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: TAKE_REVIEW_STEP_ID, nodeId: input.nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const out = result.output as TakeReviewOutput;
    const cardKind = take.card_kind;

    const stored = open.tx((tx) => {
      const ids: string[] = [];
      for (const it of out.issues) {
        const id = ulid();
        const frame = it.frame === undefined ? undefined : frames[it.frame - 1];
        const pin: Pin | null = frame === undefined ? null : { frameMs: frame.timeMs };
        tx.sqlite
          .prepare(
            "INSERT INTO issue (id, take_id, card_kind, model_id, subject_ids_json, category, severity, description, fix_instruction, likely_cause, source, note, pin_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,'review',NULL,?,?)",
          )
          .run(id, takeId, cardKind, take.model_id, JSON.stringify(subjectIds), it.category, it.severity, it.description, it.fixInstruction, it.likelyCause, pin === null ? null : JSON.stringify(pin), ctx.now);
        ids.push(id);
      }
      const pass = rubricPasses(out.scores);
      writeReviewRecord(tx.sqlite, takeId, { review: { scores: out.scores, pass, summary: out.summary, issueIds: ids, runId: result.runId ?? '', reviewedAt: ctx.now } });
      open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: {} }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { takeId, pass, issueIds: ids };
    });
    // DL-100 (2)(5): review issues count like reported ones; a failed proposal leaves the stored review as it is.
    await afterReviewIssues(ctx, open, takeId, stored.issueIds, out.issues.map((it) => it.category));
    return stored;
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
