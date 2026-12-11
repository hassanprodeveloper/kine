// Mask feather on the canvas path (A-E7-7). Upstream (opencut-classic pinned cf5e79e9, masks/feather.ts and services/renderer/mask-feather.ts) feathers on the GPU; Kine blurs the mask canvas by feather x k / 2 px, k = stage height / 1080.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { stageScale } from '../render/geometry';

export const MAX_FEATHER = 1000;

/** The blur length in stage pixels for a feather in reference pixels. */
export const featherBlurPx = (feather: number, stageHeight: number): number => (feather * stageScale(stageHeight)) / 2;

/** `ctx.filter` for a mask canvas, or 'none' with feather 0. */
export function featherFilter(feather: number, stageHeight: number): string {
  return feather > 0 ? `blur(${Math.round(featherBlurPx(feather, stageHeight) * 1000) / 1000}px)` : 'none';
}
