// MediaTime helpers (E1-T02a, A-E1-2): pure integer tick and frame maths shared by engine and renderer.
// Ported from opencut-classic apps/web/src/wasm/media-time.ts (rewritten in TS, no wasm), MIT, Copyright 2025-2026 OpenCut.
import { TICKS_PER_SECOND } from "./editor";

export type EditorFps = 24 | 25 | 30;

export function ticksPerFrame(fps: EditorFps): number {
  return TICKS_PER_SECOND / fps;
}

/** Project a fractional value onto the integer tick lattice (half away from zero, never -0). */
function roundTicks(value: number): number {
  const m = Math.round(Math.abs(value));
  return m === 0 ? 0 : value < 0 ? -m : m;
}

export function msToTicks(ms: number): number {
  return roundTicks((ms * TICKS_PER_SECOND) / 1000);
}

export function ticksToSeconds(ticks: number): number {
  return ticks / TICKS_PER_SECOND;
}

/** Nearest frame boundary in ticks; ties round up. */
export function snapToFrame(ticks: number, fps: EditorFps): number {
  const f = ticksPerFrame(fps);
  return Math.floor(ticks / f + 0.5) * f;
}

/** Frame index containing `ticks` (floor). */
export function frameOf(ticks: number, fps: EditorFps): number {
  return Math.floor(ticks / ticksPerFrame(fps));
}

/** `HH:MM:SS:FF` (A-E1-8). */
export function formatTimecode(ticks: number, fps: EditorFps): string {
  const totalFrames = frameOf(ticks, fps);
  const ff = totalFrames % fps;
  const totalSeconds = (totalFrames - ff) / fps;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(totalSeconds / 3600))}:${p(Math.floor(totalSeconds / 60) % 60)}:${p(totalSeconds % 60)}:${p(ff)}`;
}
