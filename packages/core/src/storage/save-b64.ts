// Sync image results as base64 (Task 2.05; 07 §9 "Sync images", 10 §4): `b64_json` is decoded straight to `<path>.part`,
// then the download commit path: fsync(file) -> rename -> fsync(dir) -> asset `ready` (+ attempt `sync_ready`).
// The base64 text is decoded in chunks straight into the `.part` (07 §12), after a size cap check.
// The attempt is `submitting` until the commit (04 §3: "submitting --> ready: sync provider returned image").
import { createHash } from 'node:crypto';
import { closeSync, constants, fsyncSync, lstatSync, mkdirSync, openSync, renameSync, rmSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { ulid } from 'ulid';
import { transitionAttempt, type AttemptState } from '../domain/attempt';
import { KineErrorException, kineError } from '../errors';
import type { OpenProject } from '../project/service';
import type { AssetRole, DownloadResult, Probe, ProbeInfo } from './download';
import { resolveInside } from './paths';
import { syncShotStageEngine } from '../stages/shot-stage';

export interface SaveB64Context {
  project: Pick<OpenProject, 'id' | 'root' | 'db' | 'events' | 'tx'>;
  now(): number;
  /** The downloader's ffprobe check (07 §9 "ffprobe opens the file"); runs on the `.part` before the commit. */
  probe?: Probe | undefined;
}

export interface SaveB64Input {
  attemptId: string;
  b64: string;
  /** Final project-relative path, decided at take creation (10 §3). */
  relPath: string;
  role: AssetRole;
  mime?: string;
}

/**
 * Kine safety bound on one decoded sync image (not a provider fact, Q-2-73). Checked on the encoded length before
 * any byte is copied, so a runaway response cannot fill the drive or the heap.
 */
export const MAX_B64_IMAGE_BYTES = 64 * 1024 * 1024;
/** Encoded characters handled per step; a multiple of 4 so every chunk decodes on its own (07 §12 "decoded in chunks"). */
const CHUNK_CHARS = 1 << 20;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function fsyncDir(dir: string): void {
  let fd: number | undefined;
  try {
    fd = openSync(dir, 'r');
    fsyncSync(fd);
  } catch {
    // Windows cannot open a directory for fsync; the rename is already durable there.
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** Upper bound of the decoded size, from the encoded length alone (whitespace only makes it larger). */
export const decodedSizeBound = (encodedLength: number): number => Math.floor((encodedLength * 3) / 4);

/**
 * Decodes strictly and chunk by chunk, handing each decoded piece to `sink`: whitespace may wrap lines, anything else
 * outside the alphabet, padding before the end or a dangling character is a failure. Returns the decoded size, or
 * undefined when the text is not valid base64 (or empty).
 */
function decodeChunks(b64: string, sink: (bytes: Buffer) => void): number | undefined {
  let carry = '';
  let total = 0;
  let padded = false;
  for (let i = 0; i < b64.length; i += CHUNK_CHARS) {
    const last = i + CHUNK_CHARS >= b64.length;
    const text = carry + b64.slice(i, i + CHUNK_CHARS).replace(/\s+/g, '');
    const usable = last ? text.length : text.length - (text.length % 4);
    const piece = text.slice(0, usable);
    carry = text.slice(usable);
    if (piece.length === 0) continue;
    if (padded || !BASE64.test(piece) || (last && piece.length % 4 === 1)) return undefined;
    if (piece.endsWith('=')) padded = true;
    const bytes = Buffer.from(piece, 'base64');
    total += bytes.length;
    sink(bytes);
  }
  return total > 0 ? total : undefined;
}

export async function saveB64ToAsset(ctx: SaveB64Context, input: SaveB64Input): Promise<DownloadResult> {
  const { project } = ctx;
  const sqlite = project.db.sqlite;
  const bad = (m: string) => kineError('invalid_request', m, { at: ctx.now() });

  const attempt = sqlite.prepare('SELECT id, take_id, state FROM attempt WHERE id = ?').get(input.attemptId) as { id: string; take_id: string; state: AttemptState } | undefined;
  if (attempt === undefined) throw bad(`unknown attempt ${input.attemptId}`);
  if (attempt.state !== 'submitting') throw bad(`attempt ${attempt.id} is ${attempt.state}, not submitting`); // nothing to fail

  let assetId: string | undefined;
  const written: { part?: string } = {}; // the `.part` path, once the path resolved
  /**
   * The bytes cannot be fetched again, so every failure after this point is final and immediate (Q-2-73): the asset (when
   * it exists) and the attempt fail now instead of waiting for the next restart. Messages are fixed strings.
   */
  const fail = (code: 'download_failed' | 'disk_full', message: string): never => {
    if (written.part !== undefined) rmSync(written.part, { force: true });
    const error = kineError(code, message, { retryable: false, scope: code === 'disk_full' ? 'app' : 'card', at: ctx.now() });
    project.tx((tx) => {
      const next = transitionAttempt('submitting', { type: 'fail' });
      if (next === null) throw kineError('internal', 'attempt cannot fail from submitting');
      const now = ctx.now();
      if (assetId !== undefined) tx.sqlite.prepare("UPDATE asset SET state = 'failed' WHERE id = ?").run(assetId);
      tx.sqlite.prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = ?, finished_at = ? WHERE id = ?').run(next.state, JSON.stringify(error.kine), now, attempt.id);
      tx.sqlite.prepare('UPDATE take SET status = ?, finished_at = ? WHERE id = ?').run(next.state, now, attempt.take_id);
      project.events.emit([
        ...(assetId !== undefined ? [{ type: 'asset.updated' as const, entityId: assetId, data: { state: 'failed' as const } }] : []),
        { type: 'attempt.updated', entityId: attempt.id, data: { state: next.state, pause_reason: null, error: error.kine, finished_at: now } },
        { type: 'take.upserted', entityId: attempt.take_id, data: { status: next.state, finished_at: now } },
      ]);
      syncShotStageEngine(tx, project, now, attempt.take_id);
    });
    throw error;
  };

  let finalAbs: string;
  try {
    finalAbs = resolveInside(project.root, input.relPath);
  } catch {
    return fail('download_failed', 'The image path is not valid');
  }
  const part = `${finalAbs}.part`;
  written.part = part;
  // Size cap before any copy or allocation (Q-2-73).
  if (decodedSizeBound(input.b64.length) > MAX_B64_IMAGE_BYTES) return fail('download_failed', 'The image from the provider is too large');

  // Node-first: the asset row exists (state `downloading`) before any byte is written.
  try {
    const existing = sqlite.prepare('SELECT id FROM asset WHERE rel_path = ?').get(input.relPath) as { id: string } | undefined;
    if (existing !== undefined) {
      const id = existing.id;
      project.tx((tx) => {
        tx.sqlite.prepare("UPDATE asset SET state = 'downloading', bytes_done = NULL WHERE id = ?").run(id);
        project.events.emit([{ type: 'asset.updated', entityId: id, data: { state: 'downloading' } }]);
      });
      assetId = id;
    } else {
      const id = ulid(ctx.now());
      const now = ctx.now();
      project.tx((tx) => {
        tx.sqlite
          .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES (?,'image',?,?, 'downloading', 'generated', ?)")
          .run(id, input.role, input.relPath, now);
        project.events.emit([{ type: 'asset.updated', entityId: id, data: { kind: 'image', role: input.role, rel_path: input.relPath, state: 'downloading', origin: 'generated' } }]);
      });
      assetId = id;
    }
  } catch {
    return fail('download_failed', 'Saving the image failed');
  }

  let size: number | undefined;
  const hash = createHash('sha256');
  let info: ProbeInfo = {};
  try {
    try {
      if (lstatSync(part).isSymbolicLink()) return fail('download_failed', 'Download target is not a regular file');
    } catch (e) {
      if ((e as { code?: string }).code !== 'ENOENT') throw e;
    }
    mkdirSync(dirname(finalAbs), { recursive: true });
    const fd = openSync(part, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0), 0o644);
    try {
      size = decodeChunks(input.b64, (bytes) => {
        hash.update(bytes);
        for (let off = 0; off < bytes.length; ) off += writeSync(fd, bytes, off, bytes.length - off); // short writes continue
      });
      if (size !== undefined) fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    if (size === undefined) return fail('download_failed', 'The image data from the provider was not valid');
    if (ctx.probe) {
      try {
        info = (await ctx.probe(part)) ?? {};
      } catch {
        return fail('download_failed', 'The image from the provider failed the media check');
      }
    }
    renameSync(part, finalAbs);
    fsyncDir(dirname(finalAbs));
  } catch (e) {
    if (e instanceof KineErrorException) throw e;
    if ((e as { code?: string }).code === 'ENOSPC') return fail('disk_full', 'No space left on the film drive');
    return fail('download_failed', 'Saving the image failed');
  }

  const sha256 = hash.digest('hex');
  const bytesWritten = size;
  const id = assetId;
  const now = ctx.now();
  project.tx((tx) => {
    tx.sqlite
      .prepare("UPDATE asset SET state = 'ready', sha256 = ?, size_bytes = ?, bytes_done = ?, mime = COALESCE(?, mime), codec = COALESCE(?, codec), container = COALESCE(?, container), width = COALESCE(?, width), height = COALESCE(?, height) WHERE id = ?")
      .run(sha256, bytesWritten, bytesWritten, input.mime ?? null, info.codec ?? null, info.container ?? null, info.width ?? null, info.height ?? null, id);
    const next = transitionAttempt('submitting', { type: 'sync_ready' });
    if (next === null) throw kineError('internal', 'attempt cannot be ready from submitting');
    tx.sqlite.prepare('UPDATE attempt SET state = ?, pause_reason = NULL, error_json = NULL, finished_at = ? WHERE id = ?').run(next.state, now, attempt.id);
    tx.sqlite.prepare('UPDATE take SET status = ?, output_asset_id = ?, finished_at = ? WHERE id = ?').run(next.state, id, now, attempt.take_id);
    project.events.emit([
      { type: 'asset.updated', entityId: id, data: { state: 'ready', size_bytes: bytesWritten, ...(input.mime !== undefined ? { mime: input.mime } : {}), ...(info.width !== undefined ? { width: info.width } : {}), ...(info.height !== undefined ? { height: info.height } : {}) } },
      { type: 'attempt.updated', entityId: attempt.id, data: { state: next.state, pause_reason: null, error: null, finished_at: now } },
      { type: 'take.upserted', entityId: attempt.take_id, data: { status: next.state, output_asset_id: id, finished_at: now } },
    ]);
    syncShotStageEngine(tx, project, now, attempt.take_id);
  });
  return { assetId: id, relPath: input.relPath, sha256, sizeBytes: bytesWritten };
}
