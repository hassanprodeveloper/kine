// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/ellipse.ts: the ellipse path and renderer; overlay path, interaction and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defineBoxMask } from '../box-like';

export const ellipseMask = defineBoxMask({
  type: 'ellipse',
  name: 'Ellipse',
  trace(ctx, g) {
    ctx.beginPath();
    ctx.ellipse(g.centerX, g.centerY, g.halfWidth, g.halfHeight, g.rotationRad, 0, Math.PI * 2);
  },
});
