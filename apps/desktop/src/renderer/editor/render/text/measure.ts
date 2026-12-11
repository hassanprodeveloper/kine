// Measured text element. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/text/measure-element.ts, reduced to the Kine text style (A-E6-1): no param reading by key, no animation resolution.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorTextStyle } from '@kine/schema';
import { getTextVisualRect, type TextCanvasContext } from './layout';
import { measureTextLayout, type MeasuredTextLayout, type ResolvedTextBackgroundLike } from './primitives';

export interface MeasuredTextElement extends MeasuredTextLayout {
  resolvedBackground: ResolvedTextBackgroundLike;
  visualRect: { left: number; top: number; width: number; height: number };
}

let measurementContext: TextCanvasContext | null = null;

/** A shared 1 x 1 context for measuring outside a draw. */
export function getTextMeasurementContext(): TextCanvasContext {
  if (measurementContext) return measurementContext;
  const ctx = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(1, 1).getContext('2d') : document.createElement('canvas').getContext('2d');
  if (!ctx) throw new Error('Failed to create text measurement context');
  measurementContext = ctx;
  return ctx;
}

/** Measure `content` in `style` on a stage of `canvasHeight`; the visual rect is relative to the element centre, in stage pixels. */
export function measureTextElement(args: { content: string; style: EditorTextStyle; canvasHeight: number; ctx: TextCanvasContext }): MeasuredTextElement {
  const { content, style, canvasHeight, ctx } = args;
  const layout = measureTextLayout(
    {
      content,
      fontSize: style.fontSize,
      fontFamily: style.fontFamily,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      textAlign: style.textAlign,
      textDecoration: style.textDecoration,
      letterSpacing: style.letterSpacing,
      lineHeight: style.lineHeight,
    },
    canvasHeight,
    ctx,
  );
  const resolvedBackground: ResolvedTextBackgroundLike = { ...style.background };
  const visualRect = getTextVisualRect({
    textAlign: layout.textAlign,
    block: layout.block,
    background: resolvedBackground,
    fontSizeRatio: layout.fontSizeRatio,
    stageScale: layout.stageScale,
  });
  return { ...layout, resolvedBackground, visualRect };
}
