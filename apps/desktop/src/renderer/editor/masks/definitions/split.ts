// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/split.ts: splitLineGeometry, getSplitMaskStrokeSegment, the opaque half-plane polygon (opaqueFastPath) and the analytic feather gradient; interaction and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { WHITE } from '../../render/graphics/params';
import { stageScale } from '../../render/geometry';
import { defaultBaseMaskParams } from '../box-like';
import { halfPlaneSign, lineEdgeIntersection, tracePolygon, type MaskBox, type Point } from '../geometry';
import type { MaskDefinition, MaskParamsByType } from '../registry';

// cos(π/2) is ~6e-17, not 0; snap so corners on the split line do not give spurious vertices (upstream).
const NORMAL_SNAP_EPSILON = 1e-10;
const MIN_POLYGON_AREA_PX = 0.5;
const INTERSECTION_EPSILON = 1e-6;

type SplitParams = MaskParamsByType<'split'>;

function polygonArea(v: Point[]): number {
  let area = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i]!;
    const b = v[(i + 1) % v.length]!;
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) * 0.5;
}

function lineGeometry(p: SplitParams, box: MaskBox) {
  const rad = (p.rotation * Math.PI) / 180;
  return {
    normalX: Math.abs(Math.cos(rad)) < NORMAL_SNAP_EPSILON ? 0 : Math.cos(rad),
    normalY: Math.abs(Math.sin(rad)) < NORMAL_SNAP_EPSILON ? 0 : Math.sin(rad),
    lineX: box.width / 2 + p.centerX * box.width,
    lineY: box.height / 2 + p.centerY * box.height,
  };
}

const edges = (w: number, h: number): Array<[number, number, number, number]> => [
  [0, 0, w, 0],
  [w, 0, w, h],
  [w, h, 0, h],
  [0, h, 0, 0],
];

/** The two points where the split line crosses the box outline, or null. */
export function splitStrokeSegment(p: SplitParams, box: MaskBox): [Point, Point] | null {
  const g = lineGeometry(p, box);
  const hits: Point[] = [];
  for (const [x1, y1, x2, y2] of edges(box.width, box.height)) {
    const hit = lineEdgeIntersection({ ...g, x1, y1, x2, y2 });
    if (!hit || hits.some((q) => Math.abs(q.x - hit.x) <= INTERSECTION_EPSILON && Math.abs(q.y - hit.y) <= INTERSECTION_EPSILON)) continue;
    hits.push(hit);
  }
  return hits.length === 2 ? [hits[0]!, hits[1]!] : null;
}

/** The half of the box on the positive-normal side of the line, or null when empty. */
function halfPlanePolygon(p: SplitParams, box: MaskBox): Point[] | null {
  const g = lineGeometry(p, box);
  const inside = (x: number, y: number) => halfPlaneSign({ ...g, x, y }) >= 0;
  const v: Point[] = [];
  for (const [x1, y1, x2, y2] of edges(box.width, box.height)) {
    const in1 = inside(x1, y1);
    const in2 = inside(x2, y2);
    if (in1 && in2) v.push({ x: x2, y: y2 });
    else if (in1 !== in2) {
      const hit = lineEdgeIntersection({ ...g, x1, y1, x2, y2 });
      if (hit) {
        v.push(hit);
        if (in2) v.push({ x: x2, y: y2 });
      }
    }
  }
  return v.length < 3 || polygonArea(v) < MIN_POLYGON_AREA_PX ? null : v;
}

export const splitMask: MaskDefinition<'split'> = {
  type: 'split',
  name: 'Split',
  defaultParams: () => ({ ...defaultBaseMaskParams(), centerX: 0, centerY: 0, rotation: 0 }),
  drawMask(ctx, params, box, stage) {
    ctx.fillStyle = WHITE;
    if (params.feather === 0) {
      const poly = halfPlanePolygon(params, box);
      if (poly === null) return;
      tracePolygon(ctx, poly);
      ctx.fill();
      return;
    }
    // The feather is an analytic gradient across the line (upstream), so the caller adds no blur for a split mask.
    const g = lineGeometry(params, box);
    const half = (params.feather * stageScale(stage.height)) / 2;
    const gradient = ctx.createLinearGradient(g.lineX - g.normalX * half, g.lineY - g.normalY * half, g.lineX + g.normalX * half, g.lineY + g.normalY * half);
    gradient.addColorStop(0, 'transparent');
    gradient.addColorStop(1, WHITE);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, box.width, box.height);
  },
  drawStroke(ctx, params, box, stage) {
    const seg = splitStrokeSegment(params, box);
    if (seg === null) return;
    ctx.beginPath();
    ctx.moveTo(seg[0].x, seg[0].y);
    ctx.lineTo(seg[1].x, seg[1].y);
    ctx.strokeStyle = params.strokeColor;
    ctx.lineWidth = params.strokeWidth * stageScale(stage.height);
    ctx.stroke();
  },
};
