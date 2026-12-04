// take.runQc (V9-T03, Q-V9-3): free deterministic media checks (black frames, length, loudness, silence gaps) of a shot video
// take. Runs only when asked. Stores the report in `take.review_json` (keeps any `review`); no issue rows, job, attempt or spend.
import { join } from 'node:path';
import { ulid } from 'ulid';
import { TakeRunQcPayloadSchema, TakeRunQcResultSchema } from '@kine/schema';
import type { ReviewImage } from '@kine/schema';
import { readCuts } from '../../domain/shot-cuts';
import { kineError } from '../../errors';
import { evaluateQc } from '../../qc/checks';
import { keyMoments, reviewDirRel, stripFileName } from '../../qc/sheet';
import { QC_THRESHOLDS } from '../../qc/thresholds';
import { writeReviewRecord } from '../../review/record';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface TakeRow { output_asset_id: string; scene_folder: string; shot_folder: string; card_kind: string; shot_id: string | null; duration_sec: number | null; rel_path: string | null; kind: string | null }

export const command = defineCommand({
  type: 'take.runQc',
  payload: TakeRunQcPayloadSchema,
  result: TakeRunQcResultSchema,
  stream: 'project',
  async handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    const take = open.db.sqlite
      .prepare(
        `SELECT t.output_asset_id, sc.folder_name AS scene_folder, sh.folder_name AS shot_folder, c.kind AS card_kind, c.shot_id, sh.duration_sec, a.rel_path, a.kind
         FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
         LEFT JOIN shot sh ON sh.id = c.shot_id LEFT JOIN scene sc ON sc.id = sh.scene_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
      )
      .get(takeId) as TakeRow | undefined;
    if (take === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    if (take.card_kind !== 'shot_video' || take.shot_id === null || take.duration_sec === null) throw kineError('invalid_request', `not_reviewable: take ${takeId} is not a shot video take`, { at: ctx.now });
    if (take.rel_path === null || take.kind !== 'video') throw kineError('invalid_request', `not_reviewable: take ${takeId} has no finished video`, { at: ctx.now });
    const media = ctx.engine.has('media') ? ctx.engine.get('media') : undefined;
    if (media?.runQc === undefined || !media.status().available) throw kineError('invalid_request', 'Media checks need ffmpeg, which was not found', { at: ctx.now });

    const m = await media.runQc({ videoAbs: join(open.root, take.rel_path) });
    const findings = evaluateQc(m, { duration_sec: take.duration_sec }, QC_THRESHOLDS);

    // Contact sheet and strips (V9-T04): node-first, each file gets a pending asset row, then ready.
    let contactSheet: ReviewImage | null = null;
    const strips: ReviewImage[] = [];
    if (media.writeReviewSheets !== undefined && take.scene_folder !== null && take.shot_folder !== null && m.durationMs > 0) {
      const cuts = readCuts(open.db.sqlite, take.shot_id) ?? [];
      const moments = keyMoments(cuts.map((c) => c.startSec), findings, m.durationMs);
      const dirRel = reviewDirRel(take.scene_folder, take.shot_folder, takeId);
      const wanted = [`${dirRel}/contact.jpg`, ...moments.map((_, i) => `${dirRel}/${stripFileName(i)}`)];
      const parent = take.output_asset_id;
      const ids = new Map<string, string>();
      const emit = (id: string, relPath: string, state: 'pending' | 'ready'): void =>
        void open.events.emit([{ type: 'asset.updated' as const, entityId: id, data: { kind: 'image', role: 'frame_sample', rel_path: relPath, state, origin: 'derived', parent_asset_id: parent, mime: 'image/jpeg' } }]);
      open.tx((tx) => {
        for (const rel of wanted) {
          const ex = tx.sqlite.prepare("SELECT id FROM asset WHERE parent_asset_id = ? AND role = 'frame_sample' AND rel_path = ?").get(parent, rel) as { id: string } | undefined;
          if (ex !== undefined) { ids.set(rel, ex.id); continue; }
          const id = ulid();
          tx.sqlite.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, parent_asset_id, mime, created_at) VALUES (?, 'image', 'frame_sample', ?, 'pending', 'derived', ?, 'image/jpeg', ?)").run(id, rel, parent, ctx.now);
          ids.set(rel, id);
          emit(id, rel, 'pending');
        }
      });
      await media.writeReviewSheets({ videoAbs: join(open.root, take.rel_path), dirAbs: join(open.root, dirRel), durationMs: m.durationMs, momentsMs: moments });
      open.tx((tx) => {
        for (const rel of wanted) {
          const id = ids.get(rel)!;
          const r = tx.sqlite.prepare("UPDATE asset SET state = 'ready' WHERE id = ? AND state != 'ready'").run(id);
          if (r.changes > 0) emit(id, rel, 'ready');
        }
      });
      contactSheet = { assetId: ids.get(wanted[0]!)!, relPath: wanted[0]! };
      for (const rel of wanted.slice(1)) strips.push({ assetId: ids.get(rel)!, relPath: rel });
    }
    open.tx((tx) => {
      writeReviewRecord(tx.sqlite, takeId, {
        qc: { findings, measured: { durationMs: m.durationMs, hasAudio: m.hasAudio, integratedLufs: m.integratedLufs }, contactSheet, strips, ranAt: ctx.now },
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
