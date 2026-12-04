// Contact sheet and 0.2 s action strips of a take (V9-T04, Q-V9-4). Pure time/args helpers; the files are written by the media service.
import type { QcFinding } from '@kine/schema';

export const CONTACT_COLS = 4;
export const CONTACT_ROWS = 3;
export const CELL_WIDTH = 320;
export const STRIP_OFFSETS_MS = [-400, -200, 0, 200, 400] as const;
export const MAX_MOMENTS = 4;
const DEDUP_MS = 500;

const clampMs = (t: number, durationMs: number): number => Math.min(Math.max(0, durationMs - 1), Math.max(0, Math.round(t)));

/** 12 frames at (i + 0.5) / 12 of the duration. */
export function contactSheetTimes(durationMs: number): number[] {
  const n = CONTACT_COLS * CONTACT_ROWS;
  return Array.from({ length: n }, (_, i) => clampMs(((i + 0.5) / n) * durationMs, durationMs));
}

/** Cut starts (seconds, every cut; the first is skipped), then timed findings; de-duplicated within 0.5 s, at most 4; none gives the middle. */
export function keyMoments(cutsSec: readonly number[], findings: readonly Pick<QcFinding, 'atMs'>[], durationMs: number): number[] {
  const candidates = [...cutsSec.slice(1).map((s) => Math.round(s * 1000)), ...findings.flatMap((f) => (f.atMs === null ? [] : [f.atMs]))];
  const out: number[] = [];
  for (const c of candidates) {
    const t = clampMs(c, durationMs);
    if (out.length < MAX_MOMENTS && out.every((o) => Math.abs(o - t) >= DEDUP_MS)) out.push(t);
  }
  return out.length > 0 ? out : [clampMs(durationMs / 2, durationMs)];
}

/** Five frames 0.2 s apart around the moment, clamped inside the take. */
export const stripTimes = (momentMs: number, durationMs: number): number[] => STRIP_OFFSETS_MS.map((o) => clampMs(momentMs + o, durationMs));

/** `scenes/<S>/<SH>/review/<takeId>` (relative to the project root). */
export const reviewDirRel = (sceneFolder: string, shotFolder: string, takeId: string): string => `scenes/${sceneFolder}/${shotFolder}/review/${takeId}`;

export const stripFileName = (i: number): string => `strip_${String(i + 1).padStart(2, '0')}.jpg`;

function sheetArgs(input: string, output: string, times: readonly number[], cols: number): string[] {
  const n = times.length;
  const inputs = times.flatMap((t) => ['-ss', (t / 1000).toFixed(3), '-i', input]);
  const scale = times.map((_, i) => `[${i}:v]scale=${CELL_WIDTH}:-2[v${i}]`).join(';');
  const layout = times.map((_, i) => `${i % cols === 0 ? '0' : Array.from({ length: i % cols }, () => 'w0').join('+')}_${Math.floor(i / cols) === 0 ? '0' : Array.from({ length: Math.floor(i / cols) }, () => 'h0').join('+')}`).join('|');
  const graph = `${scale};${times.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${n}:layout=${layout}[out]`;
  return ['-y', ...inputs, '-filter_complex', graph, '-map', '[out]', '-frames:v', '1', '-q:v', '4', '-c:v', 'mjpeg', '-f', 'image2', output];
}

/** One JPEG, 4 × 3 cells of 320 px wide. */
export const contactSheetArgs = (input: string, output: string, durationMs: number): string[] => sheetArgs(input, output, contactSheetTimes(durationMs), CONTACT_COLS);
/** One JPEG, 5 × 1 cells of 320 px wide, around `momentMs`. */
export const stripArgs = (input: string, output: string, momentMs: number, durationMs: number): string[] => sheetArgs(input, output, stripTimes(momentMs, durationMs), STRIP_OFFSETS_MS.length);
