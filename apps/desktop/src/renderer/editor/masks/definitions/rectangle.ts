// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/rectangle.ts: buildRectanglePath and the renderer; interaction, params and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defineBoxMask, type BoxGeometry } from '../box-like';
import { rotatePoint, tracePolygon, type MaskCtx } from '../geometry';

/** The four rotated corners of the box, as the current path (shared with cinematic bars). */
export function traceBand(ctx: MaskCtx, g: BoxGeometry): void {
  tracePolygon(
    ctx,
    [{ x: g.centerX - g.halfWidth, y: g.centerY - g.halfHeight }, { x: g.centerX + g.halfWidth, y: g.centerY - g.halfHeight }, { x: g.centerX + g.halfWidth, y: g.centerY + g.halfHeight }, { x: g.centerX - g.halfWidth, y: g.centerY + g.halfHeight }].map((p) => rotatePoint({ ...p, centerX: g.centerX, centerY: g.centerY, rotationRad: g.rotationRad })),
  );
}

export const rectangleMask = defineBoxMask({ type: 'rectangle', name: 'Rectangle', trace: traceBand });
