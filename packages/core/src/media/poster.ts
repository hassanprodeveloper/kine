// Poster JPEG for a video take (10 §5, Q-1-16): frame at 1.0 s (0 if shorter), 640 px long edge, q 4.
import type { MediaDeriveDeps } from './proxy';
import { deriveAsset } from './proxy';
import type { Progress } from './ffmpeg';

const POSTER_LONG_EDGE = 640;

export const posterSeekSec = (durationMs: number | null): number => (durationMs !== null && durationMs > 1000 ? 1 : 0);

/** Q-1-16 verbatim; `-ss` before `-i` seeks the input. */
export const posterArgs = (input: string, output: string, seekSec: number): string[] => [
  '-y', '-ss', String(seekSec), '-i', input, '-frames:v', '1',
  '-vf', `scale=w=${POSTER_LONG_EDGE}:h=${POSTER_LONG_EDGE}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
  '-q:v', '4', '-c:v', 'mjpeg', output,
];

export type PosterResult = { status: 'ready'; assetId: string } | { status: 'skipped'; reason: string };

/** Creates `proxies/<sourceAssetId>.jpg` and its `poster` asset (child of the source). */
export async function makePoster(
  deps: MediaDeriveDeps,
  sourceAssetId: string,
  opts: { signal?: AbortSignal; onProgress?(p: Progress): void } = {},
): Promise<PosterResult> {
  return deriveAsset(deps, sourceAssetId, {
    role: 'poster',
    kind: 'image',
    ext: 'jpg',
    mime: 'image/jpeg',
    buildArgs: (src, out, probe) => posterArgs(src, out, posterSeekSec(probe.durationMs)),
    check: (p) => {
      if (p.vcodec !== 'mjpeg') throw new Error(`poster codec ${p.vcodec}`);
    },
    ...opts,
  });
}
