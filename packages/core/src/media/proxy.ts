// Proxy MP4 for a video take (10 §5) and the shared "derived asset" pipeline (10 §4, 07 §10):
// node-first (a `pending` asset row is committed before ffmpeg starts), ffmpeg -> `<target>.tmp.<ext>`
// -> ffprobe -> rename, then the row becomes `ready` (or `failed`) and `asset.updated` is emitted.
import { rmSync } from 'node:fs';
import { ulid } from 'ulid';
import { kineError } from '../errors';
import type { Clock } from '../host/ports';
import type { OpenProject } from '../project/service';
import { resolveInside } from '../storage/paths';
import { tmpNameFor, type FfmpegRunner, type MediaProbe, type Progress } from './ffmpeg';

export type ProxyEncoder = 'h264_videotoolbox' | 'h264_mf';

const FILTER_TAIL = 'force_original_aspect_ratio=decrease:force_divisible_by=2';

/**
 * 10 §5 / Q-1-16: long edge 1280 (960 when the source's short edge is <= 720), never upscaling.
 * The cap keys on the SHORT edge so a portrait 720x1280 source is treated like its landscape twin (Q-1-97 (2)).
 * null = keep the size (already within the cap and even).
 */
export function proxyScale(width: number, height: number): string | null {
  const cap = Math.min(width, height) <= 720 ? 960 : 1280;
  if (Math.max(width, height) > cap) return `scale=w=${cap}:h=${cap}:${FILTER_TAIL}`;
  if (width % 2 !== 0 || height % 2 !== 0) return 'scale=trunc(iw/2)*2:trunc(ih/2)*2';
  return null;
}

export function proxyArgs(p: Pick<MediaProbe, 'width' | 'height' | 'fps' | 'hasAudio'>, encoder: ProxyEncoder, input: string, output: string): string[] {
  const vf = proxyScale(p.width, p.height);
  return [
    '-y', '-i', input,
    ...(vf ? ['-vf', vf] : []),
    ...(p.fps !== null ? ['-r', String(+p.fps.toFixed(3))] : []),
    '-c:v', encoder, '-b:v', '3M',
    ...(p.hasAudio ? ['-c:a', 'aac', '-b:a', '128k', '-ac', '2'] : ['-an']),
    '-movflags', '+faststart',
    output,
  ];
}

export const proxyEncoderFor = (platform: NodeJS.Platform): ProxyEncoder | null =>
  platform === 'darwin' ? 'h264_videotoolbox' : platform === 'win32' ? 'h264_mf' : null;

/**
 * The hardware H.264 encoder to use, or null when this build/platform has none. DL-31: null means
 * no proxy and the original is played. The VP9 fallback is task 1.29b, not built here.
 */
export function selectProxyEncoder(platform: NodeJS.Platform, available: ReadonlySet<string>): ProxyEncoder | null {
  const e = proxyEncoderFor(platform);
  return e !== null && available.has(e) ? e : null;
}

export interface MediaDeriveDeps {
  runner: FfmpegRunner;
  project: OpenProject;
  clock: Clock;
  platform?: NodeJS.Platform;
  newId?: () => string;
}

export type DeriveResult = { status: 'ready'; assetId: string } | { status: 'skipped'; reason: string };
export type ProxyResult = DeriveResult;

interface AssetRow {
  id: string;
  kind: string;
  role: string;
  rel_path: string;
  state: string;
  mime: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  size_bytes: number | null;
}

const COLS = 'id, kind, role, rel_path, state, mime, width, height, duration_ms, size_bytes';

const mimeFor = (rel: string): string | null =>
  ({ mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', jpg: 'image/jpeg', png: 'image/png' } as Record<string, string>)[rel.slice(rel.lastIndexOf('.') + 1).toLowerCase()] ?? null;

/** ffprobe fills the original's codec/container/dims/duration/fps/size (07 §10), emitting `asset.updated`. */
export async function probeAndFillAsset(deps: MediaDeriveDeps, assetId: string, signal?: AbortSignal): Promise<MediaProbe> {
  const { project, runner } = deps;
  const row = project.tx((tx) => tx.sqlite.prepare(`SELECT ${COLS} FROM asset WHERE id = ?`).get(assetId) as AssetRow | undefined);
  if (!row) throw kineError('invalid_request', `unknown asset ${assetId}`);
  const probe = await runner.probe(resolveInside(project.root, row.rel_path), signal ? { signal } : {});
  project.tx((tx) => {
    tx.sqlite
      .prepare('UPDATE asset SET mime = COALESCE(mime, ?), codec = ?, container = ?, width = ?, height = ?, duration_ms = ?, fps = ?, size_bytes = COALESCE(?, size_bytes) WHERE id = ?')
      .run(mimeFor(row.rel_path), probe.vcodec, probe.container, probe.width, probe.height, probe.durationMs, probe.fps, probe.sizeBytes ?? null, assetId);
    project.events.emit([
      {
        type: 'asset.updated',
        entityId: assetId,
        data: {
          ...(row.mime ?? mimeFor(row.rel_path) ? { mime: row.mime ?? mimeFor(row.rel_path) } : {}),
          width: probe.width,
          height: probe.height,
          duration_ms: probe.durationMs,
          ...(probe.sizeBytes !== undefined ? { size_bytes: probe.sizeBytes } : {}),
        },
      },
    ]);
  });
  return probe;
}

export interface DeriveSpec {
  role: 'proxy' | 'poster';
  kind: 'video' | 'image';
  ext: 'mp4' | 'jpg';
  mime: string;
  buildArgs(source: string, tmpOut: string, sourceProbe: MediaProbe): string[];
  check?(p: MediaProbe): void;
  signal?: AbortSignal;
  onProgress?(p: Progress): void;
}

/** `proxies/<sourceAssetId>.<ext>` is the flat, regenerable location (10 §1, §3). */
export async function deriveAsset(deps: MediaDeriveDeps, sourceAssetId: string, spec: DeriveSpec): Promise<DeriveResult> {
  const { project, runner } = deps;
  const source = project.tx((tx) => tx.sqlite.prepare(`SELECT ${COLS} FROM asset WHERE id = ?`).get(sourceAssetId) as AssetRow | undefined);
  if (!source) throw kineError('invalid_request', `unknown asset ${sourceAssetId}`);
  if (source.kind !== 'video' || source.state !== 'ready') return { status: 'skipped', reason: 'source_not_ready_video' };
  const existing = project.tx(
    (tx) => tx.sqlite.prepare('SELECT id, state FROM asset WHERE parent_asset_id = ? AND role = ?').get(sourceAssetId, spec.role) as { id: string; state: string } | undefined,
  );
  if (existing) return existing.state === 'ready' ? { status: 'ready', assetId: existing.id } : { status: 'skipped', reason: `already_${existing.state}` };

  const relPath = `proxies/${sourceAssetId}.${spec.ext}`;
  const finalAbs = resolveInside(project.root, relPath);
  const tmpAbs = tmpNameFor(finalAbs);
  const srcAbs = resolveInside(project.root, source.rel_path);
  const id = (deps.newId ?? ulid)();
  const emitState = (state: string, extra: Record<string, unknown> = {}): void =>
    void project.events.emit([{ type: 'asset.updated', entityId: id, data: { kind: spec.kind, role: spec.role, rel_path: relPath, state: state as 'pending', origin: 'derived', parent_asset_id: sourceAssetId, mime: spec.mime, ...extra } }]);

  // Node-first: the pending row exists before ffmpeg starts.
  project.tx((tx) => {
    tx.sqlite
      .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, parent_asset_id, mime, created_at) VALUES (?,?,?,?,'pending','derived',?,?,?)")
      .run(id, spec.kind, spec.role, relPath, sourceAssetId, spec.mime, deps.clock.now());
    emitState('pending');
  });

  // A `failed` row is final: it is not retried automatically on open (a bad source would loop, Q-1-97 (3)).
  // A cancelled job (project closing, abort) removes its pending row and emits `state: 'deleted'`, so the
  // next open derives it again.
  const fail = (state: 'failed' | 'removed'): void => {
    try {
      project.tx((tx) => {
        if (state === 'failed') {
          tx.sqlite.prepare("UPDATE asset SET state = 'failed' WHERE id = ?").run(id);
          emitState('failed');
        } else {
          tx.sqlite.prepare('DELETE FROM asset WHERE id = ?').run(id);
          emitState('deleted');
        }
      });
    } catch {
      // project already closed: the row is re-derived on next open
    }
  };

  try {
    const sp = await runner.probe(srcAbs, spec.signal ? { signal: spec.signal } : {});
    const out = await runner.renderAtomic({
      tmpAbs,
      finalAbs,
      args: spec.buildArgs(srcAbs, tmpAbs, sp),
      ...(spec.check ? { check: spec.check } : {}),
      ...(spec.onProgress ? { onProgress: spec.onProgress } : {}),
      ...(spec.signal ? { signal: spec.signal } : {}),
    });
    project.tx((tx) => {
      tx.sqlite
        .prepare("UPDATE asset SET state = 'ready', codec = ?, container = ?, width = ?, height = ?, duration_ms = ?, fps = ?, size_bytes = ? WHERE id = ?")
        .run(out.vcodec, out.container, out.width, out.height, out.durationMs, out.fps, out.sizeBytes ?? null, id);
      emitState('ready', { width: out.width, height: out.height, duration_ms: out.durationMs, ...(out.sizeBytes !== undefined ? { size_bytes: out.sizeBytes } : {}) });
    });
    return { status: 'ready', assetId: id };
  } catch (e) {
    rmSync(tmpAbs, { force: true });
    if (spec.signal?.aborted) {
      fail('removed');
      throw e;
    }
    fail('failed');
    return { status: 'skipped', reason: e instanceof Error ? e.message : 'encode_failed' };
  }
}

/**
 * Creates `proxies/<sourceAssetId>.mp4` with the platform's hardware H.264 encoder. No such
 * encoder in this build -> `skipped` (DL-31: no proxy, the original plays); no row is created.
 */
export async function makeProxy(
  deps: MediaDeriveDeps,
  sourceAssetId: string,
  opts: { signal?: AbortSignal; onProgress?(p: Progress): void } = {},
): Promise<ProxyResult> {
  const encoder = selectProxyEncoder(deps.platform ?? process.platform, await deps.runner.encoders());
  if (encoder === null) return { status: 'skipped', reason: 'no_hw_encoder' };
  return deriveAsset(deps, sourceAssetId, {
    role: 'proxy',
    kind: 'video',
    ext: 'mp4',
    mime: 'video/mp4',
    buildArgs: (src, out, probe) => proxyArgs(probe, encoder, src, out),
    check: (p) => {
      if (p.vcodec !== 'h264') throw new Error(`proxy codec ${p.vcodec}`);
    },
    ...opts,
  });
}
