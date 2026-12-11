// Freeform path geometry. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/freeform/path.ts: freeformLocalPointToCanvas, getFreeformCanvasGeometry (anchors only) and buildFreeformPath2D, here tracing onto a context instead of a Path2D. Parsing, point editing, segment search and SVG output are not ported (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorFreeformPathPoint } from '@kine/schema';
import type { MaskBox, MaskCtx, Point } from '../geometry';

interface Place {
  centerX: number;
  centerY: number;
  rotation: number;
  scale: number;
}

/** A path point (box units) in box pixels: scale, rotate about the centre, offset by the centre. */
export function freeformLocalPointToBox(point: Point, p: Place, box: MaskBox): Point {
  const rad = (p.rotation * Math.PI) / 180;
  const sx = point.x * box.width * p.scale;
  const sy = point.y * box.height * p.scale;
  return {
    x: box.width / 2 + p.centerX * box.width + sx * Math.cos(rad) - sy * Math.sin(rad),
    y: box.height / 2 + p.centerY * box.height + sx * Math.sin(rad) + sy * Math.cos(rad),
  };
}

/** The cubic path through the points, as the current path; closed paths end with closePath (an open path is not a mask, see isActive). */
export function traceFreeform(ctx: MaskCtx, points: EditorFreeformPathPoint[], p: Place, box: MaskBox, closed: boolean): void {
  ctx.beginPath();
  if (points.length === 0) return;
  const anchors = points.map((q) => ({
    anchor: freeformLocalPointToBox({ x: q.x, y: q.y }, p, box),
    inHandle: freeformLocalPointToBox({ x: q.x + q.inX, y: q.y + q.inY }, p, box),
    outHandle: freeformLocalPointToBox({ x: q.x + q.outX, y: q.y + q.outY }, p, box),
  }));
  const first = anchors[0]!;
  ctx.moveTo(first.anchor.x, first.anchor.y);
  for (let i = 1; i < anchors.length; i++) {
    const prev = anchors[i - 1]!;
    const cur = anchors[i]!;
    ctx.bezierCurveTo(prev.outHandle.x, prev.outHandle.y, cur.inHandle.x, cur.inHandle.y, cur.anchor.x, cur.anchor.y);
  }
  if (closed && anchors.length > 1) {
    const last = anchors[anchors.length - 1]!;
    ctx.bezierCurveTo(last.outHandle.x, last.outHandle.y, first.inHandle.x, first.inHandle.y, first.anchor.x, first.anchor.y);
    ctx.closePath();
  }
}
