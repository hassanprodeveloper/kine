// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/freeform/definition.ts: default params (empty open path), isActive (closed only) and the fill and stroke renderers (round joins and caps, inside and outside by compositing); interaction, point editing and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { WHITE } from '../../render/graphics/params';
import { stageScale } from '../../render/geometry';
import { defaultBaseMaskParams } from '../box-like';
import type { MaskDefinition } from '../registry';
import { traceFreeform } from './path';

export const freeformMask: MaskDefinition<'freeform'> = {
  type: 'freeform',
  name: 'Freeform',
  defaultParams: () => ({ ...defaultBaseMaskParams(), path: [], closed: false, centerX: 0, centerY: 0, rotation: 0, scale: 1 }),
  isActive: (p) => p.closed,
  drawMask(ctx, p, box) {
    if (!p.closed) return;
    traceFreeform(ctx, p.path, p, box, true);
    ctx.fillStyle = WHITE;
    ctx.fill();
  },
  drawStroke(ctx, p, box, stage) {
    if (!p.closed) return;
    ctx.save();
    traceFreeform(ctx, p.path, p, box, true);
    ctx.strokeStyle = p.strokeColor;
    ctx.lineWidth = p.strokeWidth * stageScale(stage.height);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    if (p.strokeAlign !== 'center') {
      ctx.globalCompositeOperation = p.strokeAlign === 'inside' ? 'destination-in' : 'destination-out';
      ctx.fillStyle = WHITE;
      ctx.fill();
    }
    ctx.restore();
  },
};
