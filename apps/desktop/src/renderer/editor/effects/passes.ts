// Canvas-path effect passes (A-E7-5). Sigma follows opencut-classic (pinned cf5e79e9) effects/definitions/blur.ts intensityToSigma with the 1080 reference stage.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorEffect } from '@kine/schema';
import { stageScale } from '../render/geometry';

/** Gaussian standard deviation in stage pixels: (intensity / 5) at the 1080 reference, isotropic. */
export const blurSigma = (intensity: number, stageHeight: number): number => (intensity / 5) * stageScale(stageHeight);

/** The CSS filter of the enabled effects in order, or 'none'. */
export function canvasFilter(effects: readonly EditorEffect[] | undefined, stageHeight: number): string {
  const parts = (effects ?? []).filter((e) => e.enabled).map((e) => `blur(${Math.round(blurSigma(e.params.intensity, stageHeight) * 1000) / 1000}px)`);
  return parts.length === 0 ? 'none' : parts.join(' ');
}
