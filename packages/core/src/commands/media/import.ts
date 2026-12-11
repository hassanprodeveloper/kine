// `media.import {kind, role, target, path?}` (03 §3, 10 §6, V14-T06): copy a picked MOV/MP4/image untouched into the film
// (`.part` -> hash -> fsync -> rename), probe it (an undecodable file leaves no row and no file) and attach it as a ready
// imported take of a video card (no attempt, no job, `model_id` NULL) or as a reference of a shot (`ShotSpec.references`) or of a look (`look.references_json`, V14-T18).
// Proxy and poster come from the media module reacting to the committed `asset.updated` of a ready video take.
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, constants, fstatSync, fsyncSync, mkdirSync, openSync, readSync, renameSync, rmSync, writeSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute } from 'node:path';
import { MediaImportPayloadSchema, MediaImportResultSchema, ShotSpecSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { takeLabel } from '../../domain/take';
import { kineError } from '../../errors';
import type { ProbeInfo } from '../../storage/download';
import { resolveInside } from '../../storage/paths';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const IMPORT_FILTERS = [{ name: 'Video and images', extensions: ['mov', 'mp4', 'png', 'jpg', 'jpeg', 'webp'] }];
export const AUDIO_FILTERS = [{ name: 'Audio', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'] }];
const MIME: Record<string, string> = {
  mov: 'video/quicktime', mp4: 'video/mp4', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', flac: 'audio/flac',
};
const EXT_KIND: Record<string, 'video' | 'image' | 'audio'> = {
  mov: 'video', mp4: 'video', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', mp3: 'audio', wav: 'audio', m4a: 'audio', aac: 'audio', ogg: 'audio', flac: 'audio',
};
const CHUNK = 1 << 20;

type Open = ReturnType<typeof openUnlockedProject>;
type Tx = Parameters<Parameters<Open['tx']>[0]>[0];
type Ev = Parameters<Open['events']['emit']>[0];

/** What a caller attaches to the new asset inside the same transaction: its path, extra events and result fields. */
export interface Attach {
  relPath?: string;
  /** Runs after the asset row exists (a take row points at it). */
  finish?: () => { events?: Ev; result?: Record<string, unknown> };
}

/**
 * Copy `absPath` untouched into the film (`.part` -> hash -> fsync -> rename), probe it and insert a ready imported asset (10 §6).
 * An undecodable file leaves no row and no file; audio without a probed duration is refused (A-E5-8). `attach` runs in the insert transaction
 * (E5-T05a uses the bare form for a downloaded sound).
 */
export async function importFileAsAsset(
  ctx: Parameters<typeof openUnlockedProject>[0],
  open: Open,
  absPath: string,
  opts: { kind: 'video' | 'image' | 'audio'; mime: string; ext: string; role?: 'take' | 'import'; attach?: (tx: Tx, assetId: string) => Attach },
): Promise<{ assetId: string; durationMs: number | undefined; extra: Record<string, unknown> }> {
  const bad = (message: string) => kineError('invalid_request', message, { at: ctx.now });
  const { kind, mime, ext } = opts;
  const probe = ctx.engine.get('downloader').probe();
  if (probe === undefined) throw bad('The media tools are not available, so this file cannot be checked');
  const tmp = resolveInside(open.root, `tmp/import.${randomBytes(6).toString('hex')}.part`);
  let finalAbs: string | undefined;
  try {
    mkdirSync(dirname(tmp), { recursive: true });
    const hash = createHash('sha256');
    let size = 0;
    try {
      const src = openSync(absPath, constants.O_RDONLY);
      try {
        if (!fstatSync(src).isFile()) throw new Error('not a file');
        const dst = openSync(tmp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0), 0o644);
        try {
          const buf = Buffer.alloc(CHUNK);
          for (;;) {
            const n = readSync(src, buf, 0, CHUNK, null);
            if (n === 0) break;
            size += n;
            hash.update(buf.subarray(0, n));
            for (let off = 0; off < n; ) off += writeSync(dst, buf, off, n - off);
          }
          if (size === 0) throw new Error('empty');
          fsyncSync(dst);
        } finally {
          closeSync(dst);
        }
      } finally {
        closeSync(src);
      }
    } catch {
      throw bad('The picked file could not be read');
    }
    let info: ProbeInfo;
    try {
      info = (await probe(tmp)) ?? {};
    } catch {
      throw bad('The file could not be decoded');
    }
    if (kind === 'audio' && (info.durationMs === undefined || !(info.durationMs > 0))) throw bad('The file could not be decoded');
    const sha256 = hash.digest('hex');
    const assetId = ulid(ctx.now);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const assetRole = opts.role ?? 'import';
    try {
      return open.tx((tx) => {
        const att = opts.attach?.(tx, assetId) ?? {};
        const relPath = att.relPath ?? `imports/${assetId}.${ext}`;
        mkdirSync(dirname(resolveInside(open.root, relPath)), { recursive: true });
        finalAbs = resolveInside(open.root, relPath);
        renameSync(tmp, finalAbs);
        tx.sqlite
          .prepare(
            "INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, codec, container, width, height, duration_ms, fps, sha256, size_bytes, bytes_done, created_at) VALUES (?,?,?,?, 'ready','imported',?,?,?,?,?,?,?,?,?,?,?)",
          )
          .run(assetId, kind, assetRole, relPath, mime, info.codec ?? null, info.container ?? null, info.width ?? null, info.height ?? null, info.durationMs ?? null, info.fps ?? null, sha256, size, size, ctx.now);
        const done = att.finish?.() ?? {};
        const events: Ev = [
          { type: 'asset.updated', entityId: assetId, data: { kind, role: assetRole, rel_path: relPath, state: 'ready', origin: 'imported', mime, size_bytes: size, ...(info.width !== undefined ? { width: info.width } : {}), ...(info.height !== undefined ? { height: info.height } : {}), ...(info.durationMs !== undefined ? { duration_ms: info.durationMs } : {}) } },
          ...(done.events ?? []),
        ];
        open.events.emit(events, emitCtx);
        return { assetId, durationMs: info.durationMs, extra: done.result ?? {} };
      });
    } catch (e) {
      if (finalAbs !== undefined) rmSync(finalAbs, { force: true }); // the transaction rolled back
      throw e;
    }
  } finally {
    rmSync(tmp, { force: true });
  }
}

export const command = defineCommand({
  type: 'media.import',
  payload: MediaImportPayloadSchema,
  result: MediaImportResultSchema,
  stream: 'project',
  async handle(ctx, { kind, role, target, path }) {
    const open = openUnlockedProject(ctx);
    const bad = (message: string) => kineError('invalid_request', message, { at: ctx.now });
    if ('editor' in target) {
      if (role !== 'reference' || (kind !== 'image' && kind !== 'audio')) throw bad('an editor import must be an image or audio');
    } else if (kind === 'audio') throw bad('an audio import must target the editor');
    else if ('lookId' in target) {
      if (role !== 'reference' || kind !== 'image') throw bad('a look reference must be an image');
    } else if (role === 'take' ? !('cardId' in target) : !('shotId' in target)) throw bad(`a ${role} needs a ${role === 'take' ? 'cardId' : 'shotId'} target`);
    if (role === 'take' && kind !== 'video') throw bad('only a video can be imported as a take');

    const picked = path ?? (await ctx.engine.get('hostRpc').call('dialog.openFile', { filters: kind === 'audio' ? AUDIO_FILTERS : IMPORT_FILTERS })).path;
    if (picked === null) return { assetId: null }; // dialog cancelled
    if (!isAbsolute(picked)) throw bad('The picked file is not usable');
    const ext = extname(picked).slice(1).toLowerCase();
    if (MIME[ext] === undefined || EXT_KIND[ext] !== kind) {
      throw bad(kind === 'audio' ? 'Pick an MP3, WAV, M4A, AAC, OGG or FLAC audio file.' : 'Pick a MOV or MP4 video, or a PNG, JPG or WEBP image.');
    }
    const assetRole = role === 'take' ? 'take' : 'import';
    const res = await importFileAsAsset(ctx, open, picked, {
      kind,
      mime: MIME[ext]!,
      ext,
      role: assetRole,
      attach: (tx, assetId) => {
        if ('cardId' in target) {
          const row = tx.sqlite
            .prepare("SELECT c.id, c.take_count, s.folder_name AS shot_folder, sc.folder_name AS scene_folder FROM card c JOIN shot s ON s.id = c.shot_id JOIN scene sc ON sc.id = s.scene_id WHERE c.id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL")
            .get(target.cardId) as { id: string; take_count: number; shot_folder: string; scene_folder: string } | undefined;
          if (row === undefined) throw bad(`unknown video card ${target.cardId}`);
          const number = (tx.sqlite.prepare('SELECT COALESCE(MAX(number), 0) AS m FROM take WHERE card_id = ?').get(row.id) as { m: number }).m + 1;
          const takeId = ulid(ctx.now);
          return {
            relPath: `scenes/${row.scene_folder}/${row.shot_folder}/takes/${takeLabel(number)}_imported.${ext}`,
            finish: () => {
              tx.sqlite
                .prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at, finished_at) VALUES (?,?,?,0,'standard',NULL,NULL,?, 'ready', ?, ?, ?)")
                .run(takeId, row.id, number, JSON.stringify({ imported: true }), assetId, ctx.now, ctx.now);
              const takeCount = row.take_count + 1;
              tx.sqlite.prepare('UPDATE card SET current_take_id = ?, take_count = ? WHERE id = ?').run(takeId, takeCount, row.id);
              return {
                result: { takeId },
                events: [
                  { type: 'take.upserted', entityId: takeId, data: { card_id: row.id, number, variant_index: 0, kind: 'standard', parent_take_id: null, model_id: null, provider: null, status: 'ready', output_asset_id: assetId, created_at: ctx.now, finished_at: ctx.now } },
                  { type: 'card.upserted', entityId: row.id, data: { current_take_id: takeId, take_count: takeCount } },
                ],
              };
            },
          };
        }
        if ('editor' in target) return {}; // an editor import is attached to nothing (A-E6-8)
        if ('lookId' in target) {
          if (tx.sqlite.prepare('SELECT 1 FROM look WHERE id = ?').get(target.lookId) === undefined) throw bad(`unknown look ${target.lookId}`);
          return {
            finish: () => {
              const row = tx.sqlite.prepare('SELECT references_json FROM look WHERE id = ?').get(target.lookId) as { references_json: string | null };
              const ids = [...(row.references_json === null ? [] : (JSON.parse(row.references_json) as string[])), assetId];
              tx.sqlite.prepare('UPDATE look SET references_json = ? WHERE id = ?').run(JSON.stringify(ids), target.lookId);
              return {};
            },
          };
        }
        const shot = tx.sqlite.prepare('SELECT spec_json FROM shot WHERE id = ?').get(target.shotId) as { spec_json: string } | undefined;
        if (shot === undefined) throw bad(`unknown shot ${target.shotId}`);
        return {
          finish: () => {
            const spec = ShotSpecSchema.parse(JSON.parse(shot.spec_json));
            spec.references.push({ role: 'style', subjectId: null, lookId: null, assetId, purpose: 'imported' });
            tx.sqlite.prepare('UPDATE shot SET spec_json = ? WHERE id = ?').run(JSON.stringify(spec), target.shotId);
            return { events: [{ type: 'shot.upserted', entityId: target.shotId, data: { spec } }] };
          },
        };
      },
    });
    if ('editor' in target && kind === 'audio') {
      return { assetId: res.assetId, durationMs: res.durationMs!, name: basename(picked, extname(picked)) };
    }
    return { assetId: res.assetId, ...res.extra };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
