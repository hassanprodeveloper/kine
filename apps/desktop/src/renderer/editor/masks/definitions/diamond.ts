// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/diamond.ts: the diamond path and renderer; overlay path, interaction and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defineBoxMask } from '../box-like';
import { rotatePoint, tracePolygon } from '../geometry';

export const diamondMask = defineBoxMask({
  type: 'diamond',
  name: 'Diamond',
  trace(ctx, g) {
    tracePolygon(
      ctx,
      [
        { x: g.centerX, y: g.centerY - g.halfHeight },
        { x: g.centerX + g.halfWidth, y: g.centerY },
        { x: g.centerX, y: g.centerY + g.halfHeight },
        { x: g.centerX - g.halfWidth, y: g.centerY },
      ].map((p) => rotatePoint({ ...p, centerX: g.centerX, centerY: g.centerY, rotationRad: g.rotationRad })),
    );
  },
});
