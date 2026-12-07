// take.reportIssue (DL-99 (1)): stores the user's note (and optional pin) as an `issue` row on a take. Category, severity and
// cause stay null until `take.analyzeIssue` fills them. card_kind and model_id come from the take's card and request; the
// subjects come from the card's look, or from the shot's looks (`shot_look`).
import { ulid } from 'ulid';
import { TakeReportIssuePayloadSchema, TakeReportIssueResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface Row { card_id: string; card_kind: string; model_id: string | null; look_id: string | null; shot_id: string | null }

export const command = defineCommand({
  type: 'take.reportIssue',
  payload: TakeReportIssuePayloadSchema,
  result: TakeReportIssueResultSchema,
  stream: 'project',
  handle(ctx, { takeId, note, pin }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite
        .prepare(
          'SELECT t.card_id, c.kind AS card_kind, t.model_id, c.look_id, c.shot_id FROM take t JOIN card c ON c.id = t.card_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL',
        )
        .get(takeId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
      let subjects: string[] = [];
      if (row.look_id !== null) {
        subjects = (tx.sqlite.prepare('SELECT subject_id AS s FROM look WHERE id = ?').all(row.look_id) as { s: string }[]).map((r) => r.s);
      } else if (row.shot_id !== null) {
        subjects = (tx.sqlite.prepare('SELECT subject_id AS s FROM shot_look WHERE shot_id = ? ORDER BY subject_id').all(row.shot_id) as { s: string }[]).map((r) => r.s);
      }
      const issueId = ulid();
      tx.sqlite
        .prepare(
          "INSERT INTO issue (id, take_id, card_kind, model_id, subject_ids_json, source, note, pin_json, created_at) VALUES (?,?,?,?,?,'user',?,?,?)",
        )
        .run(issueId, takeId, row.card_kind, row.model_id, JSON.stringify(subjects), note, pin === undefined ? null : JSON.stringify(pin), ctx.now);
      // The renderer refreshes `take.issues` on the take's entity event.
      open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: {} }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { issueId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
