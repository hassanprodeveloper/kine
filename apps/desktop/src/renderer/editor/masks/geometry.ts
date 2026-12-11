// Mask geometry helpers. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/utils.ts (halfPlaneSign, lineEdgeIntersection) and dimensions.ts, plus rotatePoint from masks/builtin/box-like.ts. The snapping helpers of masks/geometry.ts are not ported (A-E7-8: no handles).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { Matrix } from '../render/geometry';

export const DEFAULT_SHAPE_MASK_SHORT_SIDE_RATIO = 0.6;
export const MIN_MASK_DIMENSION = 0.01;
const LINE_PARALLEL_EPSILON = 1e-10;

export type MaskCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** The element's box in stage pixels before its transform (A-E6-2). */
export interface MaskBox {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

export function halfPlaneSign(a: { lineX: number; lineY: number; normalX: number; normalY: number; x: number; y: number }): number {
  return (a.x - a.lineX) * a.normalX + (a.y - a.lineY) * a.normalY;
}

export function lineEdgeIntersection(a: { lineX: number; lineY: number; normalX: number; normalY: number; x1: number; y1: number; x2: number; y2: number }): Point | null {
  const d1 = halfPlaneSign({ ...a, x: a.x1, y: a.y1 });
  const d2 = halfPlaneSign({ ...a, x: a.x2, y: a.y2 });
  const denom = d1 - d2;
  if (Math.abs(denom) < LINE_PARALLEL_EPSILON) return null;
  const t = d1 / denom;
  if (t < 0 || t > 1) return null;
  return { x: a.x1 + (a.x2 - a.x1) * t, y: a.y1 + (a.y2 - a.y1) * t };
}

export function rotatePoint(a: { x: number; y: number; centerX: number; centerY: number; rotationRad: number }): Point {
  const dx = a.x - a.centerX;
  const dy = a.y - a.centerY;
  const cos = Math.cos(a.rotationRad);
  const sin = Math.sin(a.rotationRad);
  return { x: a.centerX + dx * cos - dy * sin, y: a.centerY + dx * sin + dy * cos };
}

/** Put the element's matrix on `ctx` and move the origin to the box's top-left, so masks draw in box pixels. */
export function placeInBox(ctx: MaskCtx, m: Matrix, box: MaskBox): void {
  ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
  ctx.translate(-box.width / 2, -box.height / 2);
}

/** A closed polygon as the current path. */
export function tracePolygon(ctx: MaskCtx, points: Point[]): void {
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}
