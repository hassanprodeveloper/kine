// Sample frames from a video take (DL-99 (2) input; 10 §1/§5): N evenly spaced JPEGs, plus the pinned `frameMs`,
// written under `<shot>/keyframes/frames/<takeId>/NN.jpg`. Atomic writes; a second call with the same times reuses the files.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FfmpegRunner } from './ffmpeg';
import { tmpNameFor } from './ffmpeg';

const LONG_EDGE = 640;
export const DEFAULT_FRAME_COUNT = 6;

export interface SampledFrame {
  index: number;
  timeMs: number;
  abs: string;
}
export interface SampleFramesResult {
  frames: SampledFrame[];
  /** True when every file already existed and no ffmpeg ran. */
  reused: boolean;
}

/** Midpoints of `count` equal slices of the clip, plus the pinned time (clamped), ascending and de-duplicated. */
export function frameTimesMs(durationMs: number, count = DEFAULT_FRAME_COUNT, frameMs?: number): number[] {
  const last = Math.max(0, durationMs - 1);
  const t = new Set<number>();
  for (let i = 0; i < count; i++) t.add(Math.min(last, Math.round(((i + 0.5) / count) * durationMs)));
  if (frameMs !== undefined) t.add(Math.min(last, Math.max(0, Math.round(frameMs))));
  return [...t].sort((a, b) => a - b);
}

export const frameArgs = (input: string, output: string, timeMs: number): string[] => [
  '-y', '-ss', (timeMs / 1000).toFixed(3), '-i', input, '-frames:v', '1',
  '-vf', `scale=w=${LONG_EDGE}:h=${LONG_EDGE}:force_original_aspect_ratio=decrease:force_divisible_by=2`,
  '-q:v', '4', '-c:v', 'mjpeg', output,
];

const name = (i: number): string => `${String(i + 1).padStart(2, '0')}.jpg`;

export async function sampleFrames(
  runner: Pick<FfmpegRunner, 'run'>,
  a: { videoAbs: string; framesDirAbs: string; durationMs: number; count?: number; frameMs?: number; signal?: AbortSignal },
): Promise<SampleFramesResult> {
  const times = frameTimesMs(a.durationMs, a.count, a.frameMs);
  const frames = times.map((timeMs, index) => ({ index, timeMs, abs: join(a.framesDirAbs, name(index)) }));
  const manifest = join(a.framesDirAbs, 'frames.json');
  const want = JSON.stringify(times);
  if (existsSync(manifest) && readFileSync(manifest, 'utf8') === want && frames.every((f) => existsSync(f.abs))) return { frames, reused: true };

  mkdirSync(a.framesDirAbs, { recursive: true });
  rmSync(manifest, { force: true });
  for (const f of frames) {
    const tmp = tmpNameFor(f.abs);
    rmSync(tmp, { force: true });
    try {
      await runner.run(frameArgs(a.videoAbs, tmp, f.timeMs), a.signal ? { signal: a.signal } : {});
      renameSync(tmp, f.abs);
    } catch (e) {
      rmSync(tmp, { force: true });
      throw e;
    }
  }
  const tmpManifest = `${manifest}.tmp`;
  writeFileSync(tmpManifest, want);
  renameSync(tmpManifest, manifest);
  return { frames, reused: false };
}
