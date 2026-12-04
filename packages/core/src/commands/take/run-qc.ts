// take.runQc (V9-T03, Q-V9-3): free deterministic media checks (black frames, length, loudness, silence gaps) of a shot video
// take. Runs only when asked. Stores the report in `take.review_json` (keeps any `review`); no issue rows, job, attempt or spend.
import { join } from 'node:path';
import { TakeRunQcPayloadSchema, TakeRunQcResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { evaluateQc } from '../../qc/checks';
import { QC_THRESHOLDS } from '../../qc/thresholds';
import { writeReviewRecord } from '../../review/record';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface TakeRow { card_kind: string; shot_id: string | null; duration_sec: number | null; rel_path: string | null; kind: string | null }

export const command = defineCommand({
  type: 'take.runQc',
  payload: TakeRunQcPayloadSchema,
  result: TakeRunQcResultSchema,
  stream: 'project',
  async handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    const take = open.db.sqlite
      .prepare(
        `SELECT c.kind AS card_kind, c.shot_id, sh.duration_sec, a.rel_path, a.kind
         FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
         LEFT JOIN shot sh ON sh.id = c.shot_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
      )
      .get(takeId) as TakeRow | undefined;
    if (take === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    if (take.card_kind !== 'shot_video' || take.shot_id === null || take.duration_sec === null) throw kineError('invalid_request', `not_reviewable: take ${takeId} is not a shot video take`, { at: ctx.now });
    if (take.rel_path === null || take.kind !== 'video') throw kineError('invalid_request', `not_reviewable: take ${takeId} has no finished video`, { at: ctx.now });
    const media = ctx.engine.has('media') ? ctx.engine.get('media') : undefined;
    if (media?.runQc === undefined || !media.status().available) throw kineError('invalid_request', 'Media checks need ffmpeg, which was not found', { at: ctx.now });

    const m = await media.runQc({ videoAbs: join(open.root, take.rel_path) });
    const findings = evaluateQc(m, { duration_sec: take.duration_sec }, QC_THRESHOLDS);
    open.tx((tx) => {
      writeReviewRecord(tx.sqlite, takeId, {
        qc: { findings, measured: { durationMs: m.durationMs, hasAudio: m.hasAudio, integratedLufs: m.integratedLufs }, contactSheet: null, strips: [], ranAt: ctx.now },
      });
      open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: {} }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
    });
    return { takeId, findings };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
