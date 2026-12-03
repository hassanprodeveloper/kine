// take.analyzeIssue (DL-99 (2)): Claude analyses a reported issue. The first returned issue fills the reported row; the rest
// become new `issue` rows (source `user`, same take, note and pin). The note is never forwarded as a prompt.
import { join } from 'node:path';
import { ulid } from 'ulid';
import { TakeAnalyzeIssuePayloadSchema, TakeAnalyzeIssueResultSchema, type Pin, type TakeAnalyzeIssueOutput } from '@kine/schema';
import { KineErrorException, kineError } from '../../errors';
import { TAKE_ANALYZE_ISSUE_STEP_ID, type TakeAnalyzeIssueInput } from '../../llm/steps/take-analyze-issue';
import { recordRegressions } from '../../lessons/regress';
import { emitLessonUpserted } from '../lesson/transition';
import { proposeLessons } from '../../lessons/propose-for-issues';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface IssueRow { id: string; take_id: string; card_kind: string; model_id: string | null; subject_ids_json: string; note: string | null; pin_json: string | null }
interface TakeRow {
  request_json: string; card_id: string; node_id: string; shot_id: string | null; look_id: string | null;
  rel_path: string | null; kind: string | null; mime: string | null; duration_ms: number | null; scene_folder: string | null; shot_folder: string | null;
}

const IMAGE_MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' };
const imageMime = (rel: string, mime: string | null): string => mime ?? IMAGE_MIME[rel.split('.').pop()?.toLowerCase() ?? ''] ?? 'image/png';

export const command = defineCommand({
  type: 'take.analyzeIssue',
  payload: TakeAnalyzeIssuePayloadSchema,
  result: TakeAnalyzeIssueResultSchema,
  stream: 'project',
  async handle(ctx, { issueId }) {
    const open = openUnlockedProject(ctx);
    if (!ctx.engine.has('llmRunner')) throw kineError('internal', 'the LLM runner is not available', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const issue = sqlite
      .prepare('SELECT id, take_id, card_kind, model_id, subject_ids_json, note, pin_json FROM issue WHERE id = ?')
      .get(issueId) as IssueRow | undefined;
    if (issue === undefined) throw kineError('invalid_request', `unknown issue ${issueId}`, { at: ctx.now });
    const take = sqlite
      .prepare(
        `SELECT t.request_json, t.card_id, c.node_id, c.shot_id, c.look_id, a.rel_path, a.kind, a.mime, a.duration_ms, sc.folder_name AS scene_folder, sh.folder_name AS shot_folder
         FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
         LEFT JOIN shot sh ON sh.id = c.shot_id LEFT JOIN scene sc ON sc.id = sh.scene_id WHERE t.id = ?`,
      )
      .get(issue.take_id) as TakeRow | undefined;
    if (take === undefined || take.rel_path === null) throw kineError('invalid_request', `take ${issue.take_id} has no finished output`, { at: ctx.now });
    const pin = issue.pin_json === null ? null : (JSON.parse(issue.pin_json) as Pin);

    let attachments: TakeAnalyzeIssueInput['attachments'];
    if (take.kind === 'video') {
      if (!ctx.engine.has('media')) throw kineError('internal', 'the media service is not available', { at: ctx.now });
      if (take.duration_ms === null) throw kineError('invalid_request', `video ${issue.take_id} has not been probed yet`, { at: ctx.now });
      const framesRel = take.shot_folder !== null && take.scene_folder !== null
        ? `scenes/${take.scene_folder}/${take.shot_folder}/keyframes/frames/${issue.take_id}`
        : `proxies/frames/${issue.take_id}`;
      const { frames } = await ctx.engine.get('media').sampleFrames({
        videoAbs: join(open.root, take.rel_path),
        framesDirAbs: join(open.root, framesRel),
        durationMs: take.duration_ms,
        ...(pin?.frameMs !== undefined ? { frameMs: pin.frameMs } : {}),
      });
      attachments = frames.map((f) => ({ relPath: `${framesRel}/${String(f.index + 1).padStart(2, '0')}.jpg`, mime: 'image/jpeg', purpose: `frame ${f.index + 1} of ${frames.length} at ${f.timeMs} ms` }));
    } else {
      attachments = [{ relPath: take.rel_path, mime: imageMime(take.rel_path, take.mime), purpose: 'the output the user reported' }];
    }

    const subjectIds = JSON.parse(issue.subject_ids_json) as string[];
    const sheets: TakeAnalyzeIssueInput['sheets'] = [];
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

    const input: TakeAnalyzeIssueInput = {
      nodeId: take.node_id, cardKind: issue.card_kind, note: issue.note ?? '', pin, requestJson: take.request_json, attachments, sheets,
    };
    const result = await ctx.engine.get('llmRunner').runStep(
      { project: open, ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      { stepId: TAKE_ANALYZE_ISSUE_STEP_ID, nodeId: input.nodeId, input },
    );
    if (!result.ok) throw new KineErrorException(result.error);
    const out = result.output as TakeAnalyzeIssueOutput;

    const stored = open.tx((tx) => {
      const ids: string[] = [];
      out.issues.forEach((it, i) => {
        if (i === 0) {
          tx.sqlite
            .prepare('UPDATE issue SET category = ?, severity = ?, description = ?, fix_instruction = ?, likely_cause = ? WHERE id = ?')
            .run(it.category, it.severity, it.description, it.fixInstruction, it.likelyCause, issueId);
          ids.push(issueId);
          return;
        }
        const id = ulid();
        tx.sqlite
          .prepare(
            "INSERT INTO issue (id, take_id, card_kind, model_id, subject_ids_json, category, severity, description, fix_instruction, likely_cause, source, note, pin_json, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,'user',?,?,?)",
          )
          .run(id, issue.take_id, issue.card_kind, issue.model_id, issue.subject_ids_json, it.category, it.severity, it.description, it.fixInstruction, it.likelyCause, issue.note, issue.pin_json, ctx.now);
        ids.push(id);
      });
      if (ids.length === 0) ids.push(issueId);
      // DL-100 (5): a lesson this take's run was given did not stop the same category: count it, retire it at 2.
      recordRegressions(tx.sqlite, issue.take_id, out.issues.map((it) => it.category), ctx.now, (lessonId, patch) => emitLessonUpserted(open, ctx, lessonId, patch));
      open.events.emit([{ type: 'take.upserted' as const, entityId: issue.take_id, data: {} }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { issueIds: ids, summary: out.summary };
    });
    // DL-100 (2): recurring issues become a proposed lesson. A failed proposal never fails the analysis; the issues stay unlinked and are retried next time.
    try {
      await proposeLessons(ctx, open, stored.issueIds, false);
    } catch {
      /* retried on the next analysis */
    }
    return stored;
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
