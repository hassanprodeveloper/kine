// Retime maths (E5-T04a, A-E5-6, A-E5-7): the playback rate of a video or audio clip, in source ticks per timeline tick.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/retime/rate.ts and retime/resolve.ts (ticks instead of float seconds; no keyframed curves).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { RETIME_MAX, RETIME_MIN, snapToFrame, ticksPerFrame, type EditorFps } from '@kine/schema';

/** The part of an element the rate maths reads. */
export interface RetimeSpan {
  startTime: number;
  duration: number;
  trimStart: number;
  retime?: { rate: number; maintainPitch?: boolean | undefined } | undefined;
}

export const rateOf = (e: { retime?: { rate: number } | undefined }): number => e.retime?.rate ?? 1;

/** Keep pitch (E5-T04c): the clip's audio is time-stretched instead of resampled. Only meaningful when the rate is not 1. */
export const keepsPitch = (e: { retime?: { rate: number; maintainPitch?: boolean | undefined } | undefined }): boolean => e.retime?.maintainPitch === true && rateOf(e) !== 1;

export const clampRate = (rate: number): number => (!Number.isFinite(rate) || rate <= 0 ? 1 : Math.min(RETIME_MAX, Math.max(RETIME_MIN, rate)));

/** Source ticks at timeline time `t`. */
export const sourceAt = (e: RetimeSpan, t: number): number => e.trimStart + Math.round((t - e.startTime) * rateOf(e));

/** Source ticks the element's timeline span covers. */
export const sourceSpan = (e: Pick<RetimeSpan, 'duration' | 'retime'>): number => Math.round(e.duration * rateOf(e));

/** The frame-snapped timeline duration (at least one frame) that plays the same source span at `newRate`. */
export const durationForRate = (e: Pick<RetimeSpan, 'duration' | 'retime'>, newRate: number, fps: EditorFps): number =>
  Math.max(ticksPerFrame(fps), snapToFrame(Math.round(sourceSpan(e) / clampRate(newRate)), fps));
