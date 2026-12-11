// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/star.ts: buildStarPath (ten vertices, inner radius 0.45) and renderer; overlay path, interaction and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defineBoxMask } from '../box-like';
import { rotatePoint, tracePolygon } from '../geometry';

const STAR_INNER_RADIUS_RATIO = 0.45;
const STAR_VERTEX_COUNT = 10;

export const starMask = defineBoxMask({
  type: 'star',
  name: 'Star',
  trace(ctx, g) {
    const points = Array.from({ length: STAR_VERTEX_COUNT }, (_, i) => {
      const outer = i % 2 === 0;
      const rx = outer ? g.halfWidth : g.halfWidth * STAR_INNER_RADIUS_RATIO;
      const ry = outer ? g.halfHeight : g.halfHeight * STAR_INNER_RADIUS_RATIO;
      const angle = (i * Math.PI) / 5 - Math.PI / 2;
      return rotatePoint({ x: g.centerX + rx * Math.cos(angle), y: g.centerY + ry * Math.sin(angle), centerX: g.centerX, centerY: g.centerY, rotationRad: g.rotationRad });
    });
    tracePolygon(ctx, points);
  },
});
