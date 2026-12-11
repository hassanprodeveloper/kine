// The pure parts of the transform drags (A-E6-10): move, uniform corner scale about the node origin, rotate with a 15 degree snap.
// Ported in shape from opencut-classic (pinned cf5e79e9) apps/web/src/preview/controllers/transform-handle-controller.ts.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorTransform } from '@kine/schema';
import { stageScale, type Stage } from '../../render/geometry';
import type { Point } from './coords';

export const MIN_SCALE = 0.01;
export const SNAP_DEGREES = 15;

const round2 = (v: number) => Math.round(v * 100) / 100;

/** Move by a stage-pixel delta. */
export function dragMove(start: EditorTransform, delta: Point, stage: Stage): EditorTransform {
  const k = stageScale(stage.height);
  return { ...start, x: round2(start.x + delta.x / k), y: round2(start.y + delta.y / k) };
}

/** Uniform scale: the ratio of the pointer's distance from the origin to its distance at the start. */
export function dragScale(start: EditorTransform, origin: Point, startPointer: Point, pointer: Point): EditorTransform {
  const d0 = Math.hypot(startPointer.x - origin.x, startPointer.y - origin.y);
  const d1 = Math.hypot(pointer.x - origin.x, pointer.y - origin.y);
  const f = d0 > 1e-6 && Number.isFinite(d1 / d0) ? d1 / d0 : 1;
  const clamp = (s: number) => round4(Math.max(MIN_SCALE, s * f));
  return { ...start, scaleX: clamp(start.scaleX), scaleY: clamp(start.scaleY) };
}
const round4 = (v: number) => Math.round(v * 10000) / 10000;

const angle = (o: Point, p: Point) => (Math.atan2(p.y - o.y, p.x - o.x) * 180) / Math.PI;

/** Rotate by the pointer's angle change about the origin; `snap` rounds the result to 15 degrees. The result is in (-180, 180]. */
export function dragRotate(start: EditorTransform, origin: Point, startPointer: Point, pointer: Point, snap: boolean): EditorTransform {
  let r = start.rotate + angle(origin, pointer) - angle(origin, startPointer);
  r = ((((r + 180) % 360) + 360) % 360) - 180;
  if (r === -180) r = 180;
  r = snap ? Math.round(r / SNAP_DEGREES) * SNAP_DEGREES : round2(r);
  return { ...start, rotate: r === 0 ? 0 : r };
}
