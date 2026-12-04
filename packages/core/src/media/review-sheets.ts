// Writes the contact sheet and strips of a take (V9-T04). Atomic (`.tmp` then rename); existing files are reused.
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { contactSheetArgs, stripArgs, stripFileName } from '../qc/sheet';
import type { FfmpegRunner } from './ffmpeg';
import { tmpNameFor } from './ffmpeg';

export interface ReviewSheetsResult { contactSheet: string; strips: string[] }

export async function writeReviewSheets(
  runner: Pick<FfmpegRunner, 'run'>,
  a: { videoAbs: string; dirAbs: string; durationMs: number; momentsMs: readonly number[]; signal?: AbortSignal },
): Promise<ReviewSheetsResult> {
  mkdirSync(a.dirAbs, { recursive: true });
  const make = async (finalAbs: string, args: (out: string) => string[]): Promise<void> => {
    if (existsSync(finalAbs)) return;
    const tmp = tmpNameFor(finalAbs);
    rmSync(tmp, { force: true });
    try {
      await runner.run(args(tmp), a.signal ? { signal: a.signal } : {});
      renameSync(tmp, finalAbs);
    } catch (e) {
      rmSync(tmp, { force: true });
      throw e;
    }
  };
  const contactSheet = join(a.dirAbs, 'contact.jpg');
  await make(contactSheet, (o) => contactSheetArgs(a.videoAbs, o, a.durationMs));
  const strips: string[] = [];
  for (const [i, m] of a.momentsMs.entries()) {
    const abs = join(a.dirAbs, stripFileName(i));
    await make(abs, (o) => stripArgs(a.videoAbs, o, m, a.durationMs));
    strips.push(abs);
  }
  return { contactSheet, strips };
}
