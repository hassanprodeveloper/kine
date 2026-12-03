// Last-frame capture (V14-T02, 04 §8 Frame source, 10 §3): ffmpeg extracts the final frame of a ready video take's
// original into `<shot>/keyframes/last_T{NN}.png` and records it as a `keyframe` asset (child of the take asset).
// The provider's `return_last_frame` is UNVERIFIED and not used.
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';
import { ulid } from 'ulid';
import { resolveInside } from '../storage/paths';
import { tmpNameFor } from './ffmpeg';
import type { Progress } from './ffmpeg';
import type { MediaDeriveDeps } from './proxy';

/** `scenes/S/SH01/takes/T02_std_….mp4` -> `scenes/S/SH01/keyframes/last_T02.png`; null for a path outside that layout. */
export function lastFrameRelPath(takeRel: string): string | null {
  const m = /^(.*)\/takes\/T(\d+)_[^/]*$/.exec(takeRel);
  return m ? `${m[1]}/keyframes/last_T${m[2]}.png` : null;
}

/** `-sseof` seeks near the end; `-update 1` rewrites one image per frame, so the file ends up holding the final frame. */
export const lastFrameArgs = (input: string, output: string): string[] => ['-y', '-sseof', '-1', '-i', input, '-update', '1', '-frames:v', '999999', '-c:v', 'png', '-f', 'image2', output];

export type LastFrameResult = { status: 'ready'; assetId: string } | { status: 'skipped'; reason: string };

export async function captureLastFrame(deps: MediaDeriveDeps, takeAssetId: string, opts: { signal?: AbortSignal; onProgress?(p: Progress): void } = {}): Promise<LastFrameResult> {
  const { project, runner } = deps;
  const src = project.tx((tx) => tx.sqlite.prepare('SELECT rel_path, kind, state FROM asset WHERE id = ?').get(takeAssetId) as { rel_path: string; kind: string; state: string } | undefined);
  if (!src || src.kind !== 'video' || src.state !== 'ready') return { status: 'skipped', reason: 'source_not_ready_video' };
  const relPath = lastFrameRelPath(src.rel_path);
  if (relPath === null) return { status: 'skipped', reason: 'not_a_take_path' };
  const existing = project.tx((tx) => tx.sqlite.prepare("SELECT id, state FROM asset WHERE parent_asset_id = ? AND role = 'keyframe'").get(takeAssetId) as { id: string; state: string } | undefined);
  if (existing) return existing.state === 'ready' ? { status: 'ready', assetId: existing.id } : { status: 'skipped', reason: `already_${existing.state}` };

  const finalAbs = resolveInside(project.root, relPath);
  const tmpAbs = tmpNameFor(finalAbs);
  const id = (deps.newId ?? ulid)();
  const emit = (state: string, extra: Record<string, unknown> = {}): void =>
    void project.events.emit([{ type: 'asset.updated', entityId: id, data: { kind: 'image', role: 'keyframe', rel_path: relPath, state: state as 'pending', origin: 'derived', parent_asset_id: takeAssetId, mime: 'image/png', ...extra } }]);
  // Node-first: the pending row exists before ffmpeg starts.
  project.tx((tx) => {
    tx.sqlite
      .prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, parent_asset_id, mime, created_at) VALUES (?, 'image', 'keyframe', ?, 'pending', 'derived', ?, 'image/png', ?)")
      .run(id, relPath, takeAssetId, deps.clock.now());
    emit('pending');
  });
  try {
    mkdirSync(dirname(finalAbs), { recursive: true });
    const out = await runner.renderAtomic({
      tmpAbs,
      finalAbs,
      args: lastFrameArgs(resolveInside(project.root, src.rel_path), tmpAbs),
      check: (p) => {
        if (p.vcodec !== 'png') throw new Error(`last frame codec ${p.vcodec}`);
      },
      ...(opts.onProgress ? { onProgress: opts.onProgress } : {}),
      ...(opts.signal ? { signal: opts.signal } : {}),
    });
    project.tx((tx) => {
      tx.sqlite.prepare("UPDATE asset SET state = 'ready', codec = ?, container = ?, width = ?, height = ?, size_bytes = ? WHERE id = ?").run(out.vcodec, out.container, out.width, out.height, out.sizeBytes ?? null, id);
      emit('ready', { width: out.width, height: out.height, ...(out.sizeBytes !== undefined ? { size_bytes: out.sizeBytes } : {}) });
    });
    return { status: 'ready', assetId: id };
  } catch (e) {
    rmSync(tmpAbs, { force: true });
    try {
      project.tx((tx) => {
        if (opts.signal?.aborted) {
          tx.sqlite.prepare('DELETE FROM asset WHERE id = ?').run(id);
          emit('deleted');
        } else {
          tx.sqlite.prepare("UPDATE asset SET state = 'failed' WHERE id = ?").run(id);
          emit('failed');
        }
      });
    } catch {
      // project already closed
    }
    if (opts.signal?.aborted) throw e;
    return { status: 'skipped', reason: e instanceof Error ? e.message : 'extract_failed' };
  }
}
