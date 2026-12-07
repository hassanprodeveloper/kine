// Panel crops of a locked look sheet (05 §7, PLAN 2.09): default thirds, one PNG per panel, written once per crop version.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { CropBox, PanelCrops } from '@kine/schema';
import type { FfmpegRunner } from './ffmpeg';
import { tmpNameFor } from './ffmpeg';

export const CROP_PANELS = ['headshot', 'front', 'back'] as const;
export type CropPanel = (typeof CROP_PANELS)[number];

/** Default thirds, left to right front | back | headshot (A-V14-T03-1: the sheet's panel order is not in the spec). */
export const defaultCrops = (): PanelCrops => ({
  front: { x: 0, y: 0, w: 1 / 3, h: 1 },
  back: { x: 1 / 3, y: 0, w: 1 / 3, h: 1 },
  headshot: { x: 2 / 3, y: 0, w: 1 / 3, h: 1 },
});

export const cropFilter = (b: CropBox, width: number, height: number): string => {
  const px = (v: number, total: number): number => Math.max(1, Math.round(v * total));
  const x = Math.min(px(b.x, width) - (b.x === 0 ? 1 : 0), width - 1);
  const y = Math.min(px(b.y, height) - (b.y === 0 ? 1 : 0), height - 1);
  const w = Math.min(px(b.w, width), width - x);
  const h = Math.min(px(b.h, height), height - y);
  return `crop=${w}:${h}:${x}:${y}`;
};

export const cropArgs = (input: string, output: string, b: CropBox, width: number, height: number): string[] => [
  '-y', '-i', input, '-vf', cropFilter(b, width, height), '-frames:v', '1', output,
];

/** Stable id of a crop version: same boxes, same folder. */
export const cropsVersion = (c: PanelCrops): string =>
  createHash('sha256').update(JSON.stringify([c.headshot, c.front, c.back])).digest('hex').slice(0, 12);

export interface CropFiles {
  version: string;
  files: Record<CropPanel, string>;
  /** True when every file already existed and no ffmpeg ran. */
  reused: boolean;
}

export async function writeCropFiles(
  runner: Pick<FfmpegRunner, 'run'>,
  a: { sheetAbs: string; width: number; height: number; crops: PanelCrops; dirAbs: string; signal?: AbortSignal },
): Promise<CropFiles> {
  const version = cropsVersion(a.crops);
  const dir = join(a.dirAbs, version);
  const files = Object.fromEntries(CROP_PANELS.map((p) => [p, join(dir, `${p}.png`)])) as Record<CropPanel, string>;
  if (CROP_PANELS.every((p) => existsSync(files[p]))) return { version, files, reused: true };
  mkdirSync(dir, { recursive: true });
  for (const p of CROP_PANELS) {
    if (existsSync(files[p])) continue;
    const tmp = tmpNameFor(files[p]);
    rmSync(tmp, { force: true });
    try {
      await runner.run(cropArgs(a.sheetAbs, tmp, a.crops[p], a.width, a.height), a.signal ? { signal: a.signal } : {});
      renameSync(tmp, files[p]);
    } catch (e) {
      rmSync(tmp, { force: true });
      throw e;
    }
  }
  return { version, files, reused: false };
}
