// Timeline geometry (E1-T03, DL-134): pure zoom, time-to-pixel and ruler-spacing maths, no DOM.
// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/timeline/{scale,zoom-utils,ruler-utils,pixel-utils}.ts (constants and formulas kept, rewritten over integer ticks and the three Kine frame rates).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { TICKS_PER_SECOND, snapToFrame, type EditorFps } from '@kine/schema';

/** Upstream scale.ts: 50 px per second at zoom 1. */
export const BASE_PX_PER_SECOND = 50;
/** Upstream scale.ts. */
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 100;
/** Upstream components/interaction.ts: one zoom button or key step. */
export const ZOOM_BUTTON_FACTOR = 1.7;
/** Upstream ruler-utils.ts: closest labels and ticks. */
export const MIN_LABEL_SPACING_PX = 120;
export const MIN_TICK_SPACING_PX = 18;

const LABEL_FRAME_STEPS = [2, 3, 5, 10, 15] as const;
const TICK_FRAME_STEPS = [1, 2, 3, 5, 10, 15] as const;
const SECOND_STEPS = [1, 2, 3, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600] as const;

export function pxPerSecond(zoom: number): number {
  return BASE_PX_PER_SECOND * zoom;
}

export function clampZoom(zoom: number, minZoom: number = ZOOM_MIN): number {
  return Math.max(minZoom, Math.min(ZOOM_MAX, zoom));
}

export const zoomIn = (zoom: number, minZoom: number = ZOOM_MIN): number => clampZoom(zoom * ZOOM_BUTTON_FACTOR, minZoom);
export const zoomOut = (zoom: number, minZoom: number = ZOOM_MIN): number => clampZoom(zoom / ZOOM_BUTTON_FACTOR, minZoom);

export function timeToX(ticks: number, zoom: number): number {
  return (ticks / TICKS_PER_SECOND) * pxPerSecond(zoom);
}

/** Pixels from the content origin to ticks, clamped to [0, duration] and snapped to the frame. */
export function xToTime(x: number, zoom: number, fps: EditorFps, duration: number = Number.POSITIVE_INFINITY): number {
  const raw = Math.max(0, (x / pxPerSecond(zoom)) * TICKS_PER_SECOND);
  return snapToFrame(Math.min(raw, duration), fps);
}

/** The zoom that fits `duration` ticks into `width` px (never outside the zoom range). */
export function fitZoom(duration: number, width: number): number {
  const seconds = Math.max(duration / TICKS_PER_SECOND, 1);
  return clampZoom(Math.max(width, 0) / (seconds * BASE_PX_PER_SECOND));
}

/** Linear slider position (0-1) to an exponential zoom level (upstream zoom-utils.ts). */
export function sliderToZoom(position: number, minZoom: number): number {
  const p = Math.max(0, Math.min(1, position));
  return minZoom * (ZOOM_MAX / minZoom) ** p;
}

export function zoomToSlider(zoom: number, minZoom: number): number {
  const z = Math.max(minZoom, Math.min(ZOOM_MAX, zoom));
  return ZOOM_MAX === minZoom ? 0 : Math.log(z / minZoom) / Math.log(ZOOM_MAX / minZoom);
}

export interface RulerConfig {
  labelIntervalSeconds: number;
  tickIntervalSeconds: number;
}

/** Label and tick intervals per zoom; every label lands on a tick (upstream getRulerConfig). */
export function rulerConfig(zoom: number, fps: EditorFps): RulerConfig {
  const perFrame = pxPerSecond(zoom) / fps;
  const wholeSeconds = SECOND_STEPS.map((s) => s * fps);
  const labels = [...LABEL_FRAME_STEPS, ...wholeSeconds];
  const ticks = [...TICK_FRAME_STEPS, ...wholeSeconds];
  const last = labels[labels.length - 1]!;
  const labelFrames = labels.find((f) => f * perFrame >= MIN_LABEL_SPACING_PX) ?? last;
  const tickFrames = ticks.find((f) => f * perFrame >= MIN_TICK_SPACING_PX && labelFrames % f === 0) ?? labelFrames;
  return { labelIntervalSeconds: labelFrames / fps, tickIntervalSeconds: tickFrames / fps };
}
