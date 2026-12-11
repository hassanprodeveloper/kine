// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/heart.ts: buildHeartPath (two Béziers) and renderer; overlay path, interaction and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defineBoxMask } from '../box-like';
import { rotatePoint } from '../geometry';

export const heartMask = defineBoxMask({
  type: 'heart',
  name: 'Heart',
  trace(ctx, g) {
    const at = (lx: number, ly: number) => rotatePoint({ x: g.centerX + lx, y: g.centerY + ly, centerX: g.centerX, centerY: g.centerY, rotationRad: g.rotationRad });
    const hw = g.halfWidth;
    const hh = g.halfHeight;
    const start = at(0, -hh * 0.475);
    const r1 = at(hw, -hh * 1.225);
    const r2 = at(hw, -hh * 0.125);
    const bottom = at(0, hh * 0.725);
    const l1 = at(-hw, -hh * 0.125);
    const l2 = at(-hw, -hh * 1.225);
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.bezierCurveTo(r1.x, r1.y, r2.x, r2.y, bottom.x, bottom.y);
    ctx.bezierCurveTo(l1.x, l1.y, l2.x, l2.y, start.x, start.y);
    ctx.closePath();
  },
});
