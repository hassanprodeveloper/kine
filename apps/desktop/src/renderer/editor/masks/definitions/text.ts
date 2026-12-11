// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/masks/builtin/definitions/text.ts: measureTextMask, default params (content "Mask", fontSize 15), isActive (non-blank content), drawOpaque and renderStroke. Measuring and drawing use the E6 text layout (render/text/*); interaction, snapping and param-update dropped (A-E7-8).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle } from '@kine/schema';
import { WHITE } from '../../render/graphics/params';
import { stageScale } from '../../render/geometry';
import { setCanvasLetterSpacing } from '../../render/text/layout';
import { getTextMeasurementContext } from '../../render/text/measure';
import { drawMeasuredTextLayout, measureTextLayout, type MeasuredTextLayout } from '../../render/text/primitives';
import { defaultBaseMaskParams } from '../box-like';
import type { MaskBox, MaskCtx } from '../geometry';
import type { MaskDefinition, MaskDrawEnv, MaskParamsByType } from '../registry';

/** Upstream default size of a text mask. */
const DEFAULT_MASK_FONT_SIZE = 15;

type TextParams = MaskParamsByType<'text'>;

/** Text masks are centred; the layout is measured on the element box height (upstream measureTextMask). */
function measure(p: TextParams, box: MaskBox, env?: MaskDrawEnv): MeasuredTextLayout {
  return measureTextLayout(
    {
      content: p.content,
      fontSize: p.fontSize,
      fontFamily: p.fontFamily,
      fontWeight: p.fontWeight,
      fontStyle: p.fontStyle,
      textAlign: 'center',
      textDecoration: p.textDecoration,
      letterSpacing: p.letterSpacing,
      lineHeight: p.lineHeight,
    },
    box.height,
    env?.measureCtx ?? getTextMeasurementContext(),
  );
}

function place(ctx: MaskCtx, p: TextParams, box: MaskBox): void {
  ctx.translate(box.width / 2 + p.centerX * box.width, box.height / 2 + p.centerY * box.height);
  ctx.scale(p.scale, p.scale);
  if (p.rotation !== 0) ctx.rotate((p.rotation * Math.PI) / 180);
}

function strokeLayout(ctx: MaskCtx, layout: MeasuredTextLayout, color: string, width: number): void {
  ctx.font = layout.fontString;
  ctx.textAlign = layout.textAlign;
  ctx.textBaseline = 'middle';
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  setCanvasLetterSpacing(ctx, layout.letterSpacing);
  layout.lines.forEach((line, i) => ctx.strokeText(line, 0, i * layout.lineHeightPx - layout.block.visualCenterOffset));
}

export const textMask: MaskDefinition<'text'> = {
  type: 'text',
  name: 'Text',
  defaultParams() {
    const d = defaultTextStyle();
    return {
      ...defaultBaseMaskParams(),
      content: 'Mask',
      fontSize: DEFAULT_MASK_FONT_SIZE,
      fontFamily: 'Arial',
      fontWeight: 'normal',
      fontStyle: 'normal',
      textDecoration: 'none',
      letterSpacing: d.letterSpacing,
      lineHeight: d.lineHeight,
      centerX: 0,
      centerY: 0,
      rotation: 0,
      scale: 1,
    };
  },
  isActive: (p) => p.content.trim().length > 0,
  drawMask(ctx, p, box, _stage, env) {
    const layout = measure(p, box, env);
    ctx.save();
    place(ctx, p, box);
    drawMeasuredTextLayout({ ctx, layout, textColor: WHITE, background: null });
    ctx.restore();
  },
  drawStroke(ctx, p, box, stage, env) {
    const layout = measure(p, box, env);
    ctx.save();
    place(ctx, p, box);
    strokeLayout(ctx, layout, p.strokeColor, p.strokeWidth * stageScale(stage.height));
    if (p.strokeAlign !== 'center') {
      ctx.globalCompositeOperation = p.strokeAlign === 'inside' ? 'destination-in' : 'destination-out';
      drawMeasuredTextLayout({ ctx, layout, textColor: WHITE, background: null });
    }
    ctx.restore();
  },
};
