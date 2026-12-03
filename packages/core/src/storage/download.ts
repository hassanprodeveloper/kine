// Atomic result download (Task 1.28; 07 §9, 10 §4, 12 §7).
//   GET (Range when a .part exists) -> pipeline(body, sha256, <path>.part) -> size check -> probe -> fsync
//   -> rename -> fsync(dir) -> asset `ready` (+ attempt `downloaded` for role `take`).
// URLs stay in memory: they are never written to the database, events or logs.
import { selectFinalOnReady } from '../domain/finalize';
import { createHash } from 'node:crypto';
import {
  closeSync,
  createReadStream,
  createWriteStream,
  constants,
  existsSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { request as undiciRequest, type Dispatcher } from 'undici';
import { ulid } from 'ulid';
import { transitionAttempt, type AttemptState } from '../domain/attempt';
import { kineError, KineErrorException } from '../errors';
import { READ_TIMEOUT_MS } from '../providers/http';
import type { OpenProject } from '../project/service';
import { resolveInside } from './paths';
import { syncShotStageEngine } from '../stages/shot-stage';

export type AssetRole = 'sheet' | 'keyframe' | 'take' | 'voice_ref' | 'import' | 'proxy' | 'poster' | 'frame_sample' | 'export';

export const MAX_DOWNLOADS_PER_PROJECT = 4; // 07 §1
export const MAX_RETRIES = 5; // 07 §9 / 09: download_failed auto-retried up to 5
export const MAX_TRIES_PER_URL = 10; // 07 §9: Kine's own cap under Seedance's 100 downloads
export const PROGRESS_INTERVAL_MS = 500; // 07 §4
const BACKOFF_BASE_MS = 2_000; // 07 §7 full jitter: random(0, min(60 s, 2 s x 2^n))
const BACKOFF_CAP_MS = 60_000;

/** Media facts filled by the injected ffprobe check (1.29 provides the real one). */
export interface ProbeInfo {
  mime?: string;
  codec?: string;
  container?: string;
  width?: number;
  height?: number;
  durationMs?: number;
  fps?: number;
}
export type Probe = (file: string) => Promise<ProbeInfo | void>;

export interface DownloadInput {
  attemptId: string;
  url: string;
  /** Final project-relative path, decided at take creation (10 §3). */
  relPath: string;
  role: AssetRole;
  expectedBytes?: number;
  /** Epoch ms after which the URL is no longer valid (e.g. submit time + 24 h). */
  urlExpiresAt?: number;
  /** Whether a finished download completes the attempt (`downloaded`); default: role is `take`. */
  completesAttempt?: boolean;
}

export interface DownloadResult {
  assetId: string;
  relPath: string;
  sha256: string;
  sizeBytes: number;
}

export interface DownloadContext {
  project: Pick<OpenProject, 'id' | 'root' | 'db' | 'events' | 'tx'>;
  now(): number;
  dispatcher?: Dispatcher;
  probe?: Probe;
  /** Re-queries provider status for a fresh URL; `'expired'` = the provider no longer has the result. */
  refreshUrl?: (attemptId: string) => Promise<string | 'expired' | undefined>;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  signal?: AbortSignal;
  maxRetries?: number;
  /** Per-URL try counters, shared across calls by the pool. */
  urlTries?: Map<string, number>;
}

/** Most URL swaps (fresh URLs from status) accepted per download (Q-1-94). */
export const MAX_URL_SWAPS = 5;
const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const AUDIO_EXT = new Set(['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg']);

/** Messages are fixed strings: they reach `attempt.error_json` and events, so never raw fs/undici text or paths. */
class RetryableFailure extends Error {
  constructor(message: string, readonly cause2?: unknown) {
    super(message);
  }
}
/** Not retried (3xx, symlinked .part): the asset goes `failed` at once. */
class FatalFailure extends Error {}

function kindOf(relPath: string): 'image' | 'video' | 'audio' {
  const ext = relPath.split('.').pop()?.toLowerCase() ?? '';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (AUDIO_EXT.has(ext)) return 'audio';
  return 'video';
}

function fsyncPath(path: string): void {
  const fd = openSync(path, 'r+');
  try {
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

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

async function hashFile(file: string, hash: ReturnType<typeof createHash>): Promise<void> {
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
}

const sizeOf = (file: string): number => {
  try {
    return statSync(file).size;
  } catch {
    return 0;
  }
};

interface AssetRow {
  id: string;
  state: string;
  sha256: string | null;
  size_bytes: number | null;
}

function httpsOnly(url: string): void {
  let ok = false;
  try {
    ok = new URL(url).protocol === 'https:';
  } catch {
    ok = false;
  }
  if (!ok) throw kineError('invalid_request', 'downloads are only allowed from https URLs (12 §7)');
}

const downloadFailed = (message: string, at: number, retryable = true) =>
  kineError('download_failed', message, { retryable, scope: 'card', at });

export async function downloadAsset(ctx: DownloadContext, input: DownloadInput): Promise<DownloadResult> {
  httpsOnly(input.url);
  const { project } = ctx;
  const bad = (m: string) => kineError('invalid_request', m, { at: ctx.now() });
  const finalAbs = resolveInside(project.root, input.relPath);
  const part = `${finalAbs}.part`;
  const completes = input.completesAttempt ?? input.role === 'take';
  const sqlite = project.db.sqlite;

  const attempt = sqlite.prepare('SELECT id, take_id, state FROM attempt WHERE id = ?').get(input.attemptId) as
    | { id: string; take_id: string; state: AttemptState }
    | undefined;
  if (attempt === undefined) throw bad(`unknown attempt ${input.attemptId}`);
  if (completes && attempt.state !== 'downloading') throw bad(`attempt ${attempt.id} is ${attempt.state}, not downloading`);

  // Node-first: the asset row exists (state `downloading`) before any byte is fetched.
  let assetId: string;
  const existing = sqlite
    .prepare('SELECT id, state, sha256, size_bytes FROM asset WHERE rel_path = ?')
    .get(input.relPath) as AssetRow | undefined;
  if (existing?.state === 'ready' && existsSync(finalAbs) && existing.sha256 !== null) {
    return { assetId: existing.id, relPath: input.relPath, sha256: existing.sha256, sizeBytes: existing.size_bytes ?? sizeOf(finalAbs) };
  }
  if (existing !== undefined) {
    assetId = existing.id;
    project.tx((tx) => {
      tx.sqlite.prepare("UPDATE asset SET state = 'downloading', bytes_done = NULL WHERE id = ?").run(assetId);
      project.events.emit([{ type: 'asset.updated', entityId: assetId, data: { state: 'downloading' } }]);
    });
  } else {
    assetId = ulid(ctx.now());
    const kind = kindOf(input.relPath);
    const now = ctx.now();
    project.tx((tx) => {
      tx.sqlite
        .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, created_at) VALUES (?,?,?,?, 'downloading', 'generated', ?)")
        .run(assetId, kind, input.role, input.relPath, now);
      project.events.emit([
        { type: 'asset.updated', entityId: assetId, data: { kind, role: input.role, rel_path: input.relPath, state: 'downloading', origin: 'generated' } },
      ]);
    });
  }

  const sleep = ctx.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const random = ctx.random ?? Math.random;
  const maxRetries = ctx.maxRetries ?? MAX_RETRIES;
  const tries = ctx.urlTries ?? new Map<string, number>();
  let url = input.url;
  let expiresAt = input.urlExpiresAt;
  let failures = 0;
  let swaps = 0;

  const markLost = (): never => {
    project.tx((tx) => {
      tx.sqlite.prepare("UPDATE asset SET state = 'lost' WHERE id = ?").run(assetId);
      project.events.emit([{ type: 'asset.updated', entityId: assetId, data: { state: 'lost' } }]);
      if (completes) applyAttempt(ctx, tx.sqlite, attempt.id, { type: 'expired' }, { error: kineError('result_expired', 'The provider result has expired', { at: ctx.now(), scope: 'card' }).kine, assetId: null });
    });
    throw kineError('result_expired', 'The provider result has expired', { at: ctx.now(), scope: 'card' });
  };
  const markFailed = (err: KineErrorException): never => {
    project.tx((tx) => {
      tx.sqlite.prepare("UPDATE asset SET state = 'failed' WHERE id = ?").run(assetId);
      project.events.emit([{ type: 'asset.updated', entityId: assetId, data: { state: 'failed' } }]);
      if (completes) recordAttemptError(ctx, tx.sqlite, attempt.id, err.kine);
    });
    throw err;
  };

  for (;;) {
    if (ctx.signal?.aborted) throw ctx.signal.reason ?? new Error('aborted');
    if (expiresAt !== undefined && ctx.now() >= expiresAt) markLost();
    if ((tries.get(url) ?? 0) >= MAX_TRIES_PER_URL) markLost();
    tries.set(url, (tries.get(url) ?? 0) + 1);
    try {
      const done = await fetchOnce(ctx, assetId, url, part, input.expectedBytes);
      // Commit: fsync(file) -> rename -> fsync(dir) -> asset ready.
      mkdirSync(dirname(finalAbs), { recursive: true });
      renameSync(part, finalAbs);
      fsyncDir(dirname(finalAbs));
      const now = ctx.now();
      const info = done.info;
      project.tx((tx) => {
        tx.sqlite
          .prepare(
            "UPDATE asset SET state = 'ready', sha256 = ?, size_bytes = ?, bytes_done = ?, mime = COALESCE(?, mime), codec = COALESCE(?, codec), container = COALESCE(?, container), width = COALESCE(?, width), height = COALESCE(?, height), duration_ms = COALESCE(?, duration_ms), fps = COALESCE(?, fps) WHERE id = ?",
          )
          .run(done.sha256, done.size, done.size, info.mime ?? null, info.codec ?? null, info.container ?? null, info.width ?? null, info.height ?? null, info.durationMs ?? null, info.fps ?? null, assetId);
        project.events.emit([
          {
            type: 'asset.updated',
            entityId: assetId,
            data: {
              state: 'ready',
              size_bytes: done.size,
              ...(info.mime !== undefined ? { mime: info.mime } : {}),
              ...(info.width !== undefined ? { width: info.width } : {}),
              ...(info.height !== undefined ? { height: info.height } : {}),
              ...(info.durationMs !== undefined ? { duration_ms: info.durationMs } : {}),
            },
          },
        ]);
        if (completes) applyAttempt(ctx, tx.sqlite, attempt.id, { type: 'downloaded' }, { error: null, assetId, finishedAt: now });
      });
      return { assetId, relPath: input.relPath, sha256: done.sha256, sizeBytes: done.size };
    } catch (e) {
      if (ctx.signal?.aborted) throw e; // crash/close: keep .part and the `downloading` rows for resume
      if (e instanceof KineErrorException) throw e;
      if (e instanceof FatalFailure) markFailed(downloadFailed(e.message, ctx.now(), false));
      if ((e as { code?: string }).code === 'ENOSPC') throw kineError('disk_full', 'No space left on the film drive', { at: ctx.now(), scope: 'app' });
      failures++;
      const err = downloadFailed(e instanceof RetryableFailure ? e.message : 'Download failed', ctx.now());
      if (failures > maxRetries) markFailed(err);
      project.tx((tx) => {
        if (completes) applyAttempt(ctx, tx.sqlite, attempt.id, { type: 'retry_download' }, { error: err.kine, assetId: null });
      });
      await sleep(Math.floor(random() * Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** (failures - 1))));
      let fresh: string | 'expired' | undefined;
      try {
        fresh = await ctx.refreshUrl?.(attempt.id);
      } catch {
        // A failed status query is one more retryable failure; the old URL stays (Q-1-94).
        failures++;
        if (failures > maxRetries) markFailed(downloadFailed('Download failed', ctx.now()));
        continue;
      }
      if (fresh === 'expired') markLost();
      if (typeof fresh === 'string' && fresh !== url && swaps < MAX_URL_SWAPS) {
        httpsOnly(fresh);
        swaps++;
        expiresAt = undefined;
        url = fresh;
      }
    }
  }
}

/** Calls `emit` at most once per `intervalMs` of `now()` time (07 §4: 1 progress event per asset per 500 ms). */
export function createProgressThrottle(now: () => number, intervalMs: number, emit: () => void): () => void {
  let last = Number.NEGATIVE_INFINITY;
  return () => {
    const t = now();
    if (t - last < intervalMs) return;
    last = t;
    emit();
  };
}

interface Fetched {
  sha256: string;
  size: number;
  info: ProbeInfo;
}

async function fetchOnce(ctx: DownloadContext, assetId: string, url: string, part: string, expectedBytes: number | undefined): Promise<Fetched> {
  mkdirSync(dirname(part), { recursive: true });
  try {
    if (lstatSync(part).isSymbolicLink()) throw new FatalFailure('Download target is not a regular file');
  } catch (e) {
    if (e instanceof FatalFailure) throw e;
  }
  let offset = sizeOf(part);
  let res: Dispatcher.ResponseData;
  try {
    res = await undiciRequest(url, {
      method: 'GET',
      headers: offset > 0 ? { range: `bytes=${offset}-` } : {},
      ...(ctx.dispatcher ? { dispatcher: ctx.dispatcher } : {}),
      ...(ctx.signal ? { signal: ctx.signal } : {}),
      headersTimeout: READ_TIMEOUT_MS,
      bodyTimeout: READ_TIMEOUT_MS,
    });
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    throw new RetryableFailure('download request failed', e);
  }

  const status = res.statusCode;
  const header = (name: string): string | undefined => {
    const v = res.headers[name];
    return Array.isArray(v) ? v.join(', ') : v === undefined ? undefined : String(v);
  };
  // UNVERIFIED (Q-1-94, PL-20): 403/404/410 are not documented as "expired"; they are ordinary retryable
  // failures that trigger a fresh-URL query. `lost` comes only from documented signals (see downloadAsset).
  if (status >= 300 && status < 400) {
    await res.body.dump();
    throw new FatalFailure('Redirects are not followed');
  }
  if (status === 416) {
    await res.body.dump();
    rmSync(part, { force: true }); // our .part does not fit the file; start over
    throw new RetryableFailure('range not satisfiable');
  }
  if (status !== 200 && status !== 206) {
    await res.body.dump();
    throw new RetryableFailure(`unexpected HTTP status ${status}`);
  }

  const hash = createHash('sha256');
  let total: number | undefined;
  const length = Number(header('content-length'));
  let flags: number;
  if (status === 206) {
    const m = /^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(header('content-range') ?? '');
    if (!m || Number(m[1]) !== offset) {
      await res.body.dump();
      rmSync(part, { force: true });
      throw new RetryableFailure('invalid Content-Range');
    }
    total = m[3] !== '*' ? Number(m[3]) : Number.isFinite(length) && length > 0 ? offset + length : undefined;
    await hashFile(part, hash);
    flags = constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | (constants.O_NOFOLLOW ?? 0);
  } else {
    offset = 0; // 200 instead of 206: restart from 0
    total = Number.isFinite(length) && length > 0 ? length : undefined;
    flags = constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | (constants.O_NOFOLLOW ?? 0);
  }

  let done = offset;
  const sqlite = ctx.project.db.sqlite;
  const tick = createProgressThrottle(ctx.now, PROGRESS_INTERVAL_MS, () => {
    sqlite.prepare('UPDATE asset SET bytes_done = ? WHERE id = ?').run(done, assetId);
    ctx.project.events.emitVolatile('download.progress', assetId, { assetId, bytesDone: done, bytesTotal: total ?? null });
  });
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      hash.update(chunk);
      done += chunk.length;
      tick();
      cb(null, chunk);
    },
  });
  try {
    await pipeline(res.body, counter, createWriteStream(part, { fd: openSync(part, flags, 0o644), autoClose: true }), ...(ctx.signal ? [{ signal: ctx.signal }] : []));
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    if ((e as { code?: string }).code === 'ENOSPC') throw e;
    throw new RetryableFailure('download interrupted', e);
  }

  const size = sizeOf(part);
  const want = [total, expectedBytes].find((n): n is number => n !== undefined && n > 0);
  if (want !== undefined && size !== want) {
    if (size > want) rmSync(part, { force: true }); // corrupt; a short part can still be resumed
    throw new RetryableFailure(`size mismatch: got ${size}, expected ${want}`);
  }
  fsyncPath(part);

  let info: ProbeInfo = {};
  if (ctx.probe) {
    try {
      info = (await ctx.probe(part)) ?? {};
    } catch (e) {
      if (ctx.signal?.aborted) throw e;
      rmSync(part, { force: true });
      throw new RetryableFailure('downloaded file failed the media check', e);
    }
    if (ctx.signal?.aborted) throw ctx.signal.reason ?? new Error('aborted');
  }
  return { sha256: hash.digest('hex'), size, info };
}

interface AttemptRow {
  take_id: string;
  state: AttemptState;
}

/** Applies one 04 §3 attempt transition and mirrors it on the take; emits `attempt.updated` / `take.upserted`. */
function applyAttempt(
  ctx: DownloadContext,
  sqlite: OpenProject['db']['sqlite'],
  attemptId: string,
  event: { type: 'downloaded' | 'expired' | 'retry_download' },
  extra: { error: ReturnType<typeof kineError>['kine'] | null; assetId: string | null; finishedAt?: number },
): void {
  const row = sqlite.prepare('SELECT take_id, state FROM attempt WHERE id = ?').get(attemptId) as AttemptRow | undefined;
  if (row === undefined) return;
  const next = transitionAttempt(row.state, event);
  if (next === null) throw kineError('internal', `attempt ${attemptId}: ${event.type} not allowed from ${row.state}`, { at: ctx.now() });
  const finished = next.state === 'downloading' ? null : (extra.finishedAt ?? ctx.now());
  sqlite
    .prepare('UPDATE attempt SET state = ?, pause_reason = ?, error_json = ?, finished_at = ? WHERE id = ?')
    .run(next.state, next.pauseReason, extra.error === null ? null : JSON.stringify(extra.error), finished, attemptId);
  const events: Parameters<OpenProject['events']['emit']>[0] = [
    { type: 'attempt.updated', entityId: attemptId, data: { state: next.state, pause_reason: next.pauseReason, error: extra.error, finished_at: finished } },
  ];
  if (next.state !== 'downloading') {
    sqlite
      .prepare('UPDATE take SET status = ?, output_asset_id = COALESCE(?, output_asset_id), finished_at = ? WHERE id = ?')
      .run(next.state, extra.assetId, finished, row.take_id);
    events.push({
      type: 'take.upserted',
      entityId: row.take_id,
      data: { status: next.state, finished_at: finished, ...(extra.assetId !== null ? { output_asset_id: extra.assetId } : {}) },
    });
  }
  ctx.project.events.emit(events);
  if (next.state !== 'downloading') syncShotStageEngine(ctx.project.db, ctx.project, ctx.now(), row.take_id);
  // W25, A-8: a ready final take becomes the selected take of its approved shot.
  if (next.state === 'ready') selectFinalOnReady(sqlite, ctx.project.events, row.take_id, extra.finishedAt ?? ctx.now());
}

/** Records the last download error on a `downloading` attempt without leaving that state (04 §3 has no fail edge). */
function recordAttemptError(ctx: DownloadContext, sqlite: OpenProject['db']['sqlite'], attemptId: string, error: ReturnType<typeof kineError>['kine']): void {
  sqlite.prepare('UPDATE attempt SET error_json = ? WHERE id = ?').run(JSON.stringify(error), attemptId);
  ctx.project.events.emit([{ type: 'attempt.updated', entityId: attemptId, data: { error } }]);
}

// ---------------------------------------------------------------------------------------------------------------
// Pool: max 4 concurrent downloads per project (07 §1); project close aborts them and keeps the .part files.

export interface DownloaderOptions {
  maxPerProject?: number;
  /** Test seam; defaults to `downloadAsset`. */
  run?: (ctx: DownloadContext, input: DownloadInput) => Promise<DownloadResult>;
  probe?: Probe;
}

export interface Downloader {
  download(ctx: DownloadContext, input: DownloadInput): Promise<DownloadResult>;
  abortProject(projectId: string): void;
  /** 1.29 installs the real ffprobe check here; until then downloads run without a media check. */
  setProbe(probe: Probe | undefined): void;
  /** The installed media check, so other commit paths (sync b64 images, 2.05) run the same probe. */
  probe(): Probe | undefined;
  inFlight(projectId: string): number;
}

interface Lane {
  running: number;
  queue: (() => void)[];
  abort: AbortController;
  /** Tries per URL (Q-1-94): owned here so they survive re-entry and user Retry. */
  tries: Map<string, number>;
}

export function createDownloader(opts: DownloaderOptions = {}): Downloader {
  const max = opts.maxPerProject ?? MAX_DOWNLOADS_PER_PROJECT;
  const run = opts.run ?? downloadAsset;
  let probe = opts.probe;
  const lanes = new Map<string, Lane>();
  const laneOf = (id: string): Lane => {
    let l = lanes.get(id);
    if (l === undefined) lanes.set(id, (l = { running: 0, queue: [], abort: new AbortController(), tries: new Map() }));
    return l;
  };
  return {
    async download(ctx, input) {
      const lane = laneOf(ctx.project.id);
      const signal = lane.abort.signal;
      if (lane.running >= max) await new Promise<void>((r) => lane.queue.push(r));
      else lane.running++;
      try {
        if (signal.aborted) throw signal.reason ?? new Error('aborted');
        return await run({ ...ctx, signal, urlTries: lane.tries, ...(ctx.probe ?? probe ? { probe: (ctx.probe ?? probe)! } : {}) }, input);
      } finally {
        const next = lane.queue.shift();
        if (next) next(); // hand the slot over
        else lane.running--;
      }
    },
    abortProject(id) {
      const lane = lanes.get(id);
      if (lane === undefined) return;
      lane.abort.abort(new Error('project closed'));
      lanes.delete(id);
    },
    setProbe(p) {
      probe = p;
    },
    probe: () => probe,
    inFlight: (id) => lanes.get(id)?.running ?? 0,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Startup (10 §4): delete stray *.part files that no downloading attempt will resume.

function* walk(dir: string): Generator<string> {
  let names: string[];
  try {
    names = readdirSync(dir, { withFileTypes: true }).map((d) => (d.isDirectory() ? `${d.name}/` : d.name));
  } catch {
    return;
  }
  for (const n of names) {
    if (n.endsWith('/')) {
      if (n !== '.kine/' && n !== 'tmp/') yield* walk(join(dir, n));
    } else yield join(dir, n);
  }
}

/** Returns the number of files removed. A `.part` is kept only for a `downloading` asset whose take is not finished. */
export function cleanStrayParts(project: Pick<OpenProject, 'root' | 'db'>): number {
  const keep = project.db.sqlite.prepare(
    `SELECT 1 FROM asset a WHERE a.rel_path = ? AND a.state = 'downloading'
       AND NOT EXISTS (SELECT 1 FROM take t WHERE json_extract(t.request_json, '$.relPath') = a.rel_path
                       AND t.status IN ('ready','failed','cancelled','lost'))`,
  );
  let removed = 0;
  for (const file of walk(project.root)) {
    if (!file.endsWith('.part')) continue;
    const rel = relative(project.root, file).split(sep).join('/').slice(0, -'.part'.length);
    if (keep.get(rel) !== undefined) continue;
    rmSync(file, { force: true });
    removed++;
  }
  return removed;
}
