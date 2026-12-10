// Fast export of the edited timeline (E4-T02, A-E4-3, spec 10 §7): cut each segment, encode it, join with the concat demuxer.
// ffmpeg runs only through FfmpegRunner (10 §5).
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RENDER_CHANNELS, RENDER_SAMPLE_RATE, ticksToSeconds } from '@kine/schema';
import type { EditorExportPlan, EditorExportSegment } from '../editor/export-plan';
import { canPassthrough, exportArgs, type ExportFormat } from './export';
import { SPAWN_FLAGS, type FfmpegRunner, type MediaProbe } from './ffmpeg';

export interface EditorExportDeps {
  runner: Pick<FfmpegRunner, 'run' | 'probe'>;
  platform: NodeJS.Platform;
  /** Absolute path of a ready asset's file. */
  assetAbs: (assetId: string) => string;
  /** Output file stem (the project name, sanitised). */
  base: string;
}

const isMov = (f: ExportFormat): boolean => f.startsWith('mov_');
export const editorExt = (f: ExportFormat): 'mp4' | 'mov' => (isMov(f) ? 'mov' : 'mp4');
const even = (n: number): number => Math.max(2, n - (n % 2));

/** One segment, cut by `-ss`/`-t` before `-i` and encoded with the `exportArgs` settings for `format`, letterboxed to `size`. */
export function editorSegmentArgs(
  format: ExportFormat,
  probe: MediaProbe,
  seg: EditorExportSegment,
  fps: number,
  size: { width: number; height: number },
  inAbs: string,
  outAbs: string,
  platform: NodeJS.Platform,
): string[] {
  // A cut is never on a copied keyframe, so the probe is made to miss `canPassthrough`; the bitrate follows the output size.
  const forced = exportArgs(format, { ...probe, width: size.width, height: size.height, vcodec: 'editor-cut' }, inAbs, outAbs, platform);
  const rest = forced.slice(3, -1); // after `-y -i <in>`, before the output
  const { width: w, height: h } = size;
  const vf = `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1`;
  return ['-y', '-ss', String(ticksToSeconds(seg.inTicks)), '-t', String(ticksToSeconds(seg.durationTicks)), '-i', inAbs, '-vf', vf, '-r', String(fps), ...rest, outAbs];
}

/**
 * Render-path encode (A-E4-5): RGBA frames on stdin plus the `audio.pcm` file. Encoder and audio settings come from `exportArgs`.
 * Main spawns it, so the spawn flags are here, without `-nostdin` (stdin is the frame pipe).
 */
export function editorRenderArgs(
  format: ExportFormat,
  size: { width: number; height: number; fps: number },
  audioAbs: string,
  outAbs: string,
  platform: NodeJS.Platform,
): string[] {
  const { width, height, fps } = size;
  const forced = exportArgs(format, { width, height, fps, durationMs: null, vcodec: 'editor-render', hasAudio: true, container: '' }, 'unused', outAbs, platform);
  const rest = forced.slice(3, -1); // after `-y -i <in>`, before the output
  return [
    ...SPAWN_FLAGS.slice(1),
    '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0',
    '-f', 's16le', '-ar', String(RENDER_SAMPLE_RATE), '-ac', String(RENDER_CHANNELS), '-i', audioAbs,
    ...rest, '-shortest', outAbs,
  ];
}

/** concat demuxer list; single quotes in a path are escaped as `'\''`. */
export function concatListText(files: string[]): string {
  return files.map((f) => `file '${f.replace(/'/g, "'\\''")}'\n`).join('');
}

export function editorConcatArgs(listAbs: string, outAbs: string, format: ExportFormat): string[] {
  return ['-y', '-f', 'concat', '-safe', '0', '-i', listAbs, '-c', 'copy', ...(isMov(format) ? [] : ['-movflags', '+faststart']), outAbs];
}

/** True when every segment is whole, copyable and shares size, fps and audio presence (A-E4-3 shortcut). */
function allPassthrough(format: ExportFormat, plan: EditorExportPlan, probes: MediaProbe[], fps: number): boolean {
  const first = probes[0];
  if (first === undefined) return false;
  const frameMs = 1000 / fps;
  return plan.segments.every((s, i) => {
    const p = probes[i]!;
    const whole = s.inTicks === 0 && p.durationMs !== null && Math.abs(ticksToSeconds(s.durationTicks) * 1000 - p.durationMs) < frameMs;
    return whole && canPassthrough(format, p) && p.width === first.width && p.height === first.height && p.fps === first.fps && p.hasAudio === first.hasAudio && p.acodec === first.acodec;
  });
}

/**
 * Writes `<tmpAbs>/<base>.<ext>`. `tick(done, frac)` counts segments done, the join being the last step (total = segments + 1).
 * Aborting `signal` aborts the running ffmpeg; the caller removes `tmpAbs`.
 */
export async function renderEditorFast(
  deps: EditorExportDeps,
  plan: EditorExportPlan,
  fps: number,
  tmpAbs: string,
  format: ExportFormat,
  signal: AbortSignal,
  tick: (done: number, frac: number) => void,
): Promise<string> {
  const { runner, platform } = deps;
  mkdirSync(tmpAbs, { recursive: true });
  const outAbs = join(tmpAbs, `${deps.base}.${editorExt(format)}`);
  const probes: MediaProbe[] = [];
  for (const s of plan.segments) probes.push(await runner.probe(deps.assetAbs(s.assetId), { signal }));
  const first = probes[0];
  if (first === undefined) throw new Error('editor export has no segments');
  const size = { width: even(first.width), height: even(first.height) };
  const files: string[] = [];
  const temp: string[] = [];
  if (allPassthrough(format, plan, probes, fps)) {
    for (const s of plan.segments) files.push(deps.assetAbs(s.assetId));
    tick(plan.segments.length, 0);
  } else {
    for (const [i, s] of plan.segments.entries()) {
      if (signal.aborted) return outAbs;
      const segAbs = join(tmpAbs, `seg_${String(i + 1).padStart(4, '0')}.${editorExt(format)}`);
      temp.push(segAbs);
      files.push(segAbs);
      const args = editorSegmentArgs(format, probes[i]!, s, fps, size, deps.assetAbs(s.assetId), segAbs, platform);
      const totalMs = ticksToSeconds(s.durationTicks) * 1000;
      await runner.run(args, {
        signal,
        onProgress: (p) => {
          if (p.outTimeMs !== null && totalMs > 0) tick(i, Math.min(p.outTimeMs / totalMs, 1) * 0.999);
        },
      });
      tick(i + 1, 0);
    }
  }
  if (signal.aborted) return outAbs;
  const listAbs = join(tmpAbs, 'concat.txt');
  temp.push(listAbs);
  writeFileSync(listAbs, concatListText(files));
  await runner.run(editorConcatArgs(listAbs, outAbs, format), { signal });
  for (const f of temp) rmSync(f, { force: true });
  return outAbs;
}
