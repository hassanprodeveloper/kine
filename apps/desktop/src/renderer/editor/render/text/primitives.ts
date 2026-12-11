// Text layout resolution, measuring and drawing. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/text/primitives.ts; stroke drawing dropped (A-E6-1: no effects), font size clamped to 5..300, background padding also scaled by the stage (A-E6-T01c-1).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle } from '@kine/schema';
import {
  CORNER_RADIUS_MAX,
  CORNER_RADIUS_MIN,
  FONT_SIZE_SCALE_REFERENCE,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
  drawTextDecoration,
  getTextBackgroundRect,
  measureTextBlock,
  setCanvasLetterSpacing,
  type TextAlign,
  type TextBlockMeasurement,
  type TextCanvasContext,
} from './layout';
import { REFERENCE_STAGE_HEIGHT } from '../geometry';

export type TextFontWeight = 'normal' | 'bold';
export type TextFontStyle = 'normal' | 'italic';
export type TextDecoration = 'none' | 'underline' | 'line-through';

export interface TextLayoutParams {
  content: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: TextFontWeight;
  fontStyle: TextFontStyle;
  textAlign: TextAlign;
  textDecoration?: TextDecoration;
  letterSpacing?: number;
  lineHeight?: number;
}

export interface ResolvedTextLayout {
  scaledFontSize: number;
  fontString: string;
  letterSpacing: number;
  lineHeightPx: number;
  fontSizeRatio: number;
  /** Stage height over the 1080 reference (A-E6-2). */
  stageScale: number;
  textAlign: TextAlign;
  textDecoration: TextDecoration;
}

export interface MeasuredTextLayout extends ResolvedTextLayout {
  lines: string[];
  lineMetrics: TextMetrics[];
  block: TextBlockMeasurement;
}

export interface ResolvedTextBackgroundLike {
  enabled: boolean;
  color: string;
  paddingX: number;
  paddingY: number;
  offsetX: number;
  offsetY: number;
  cornerRadius: number;
}

export const clampFontSize = (fontSize: number): number => Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, fontSize));

export const quoteFontFamily = (fontFamily: string): string => `"${fontFamily.replace(/"/g, '\\"')}"`;

export function buildTextFontString(a: { fontFamily: string; fontWeight: TextFontWeight; fontStyle: TextFontStyle; scaledFontSize: number }): string {
  return `${a.fontStyle} ${a.fontWeight} ${a.scaledFontSize}px ${quoteFontFamily(a.fontFamily)}, sans-serif`;
}

export function resolveTextLayout(text: TextLayoutParams, canvasHeight: number): ResolvedTextLayout {
  const d = defaultTextStyle();
  const fontSize = clampFontSize(text.fontSize);
  const scaledFontSize = fontSize * (canvasHeight / FONT_SIZE_SCALE_REFERENCE);
  const fontWeight = text.fontWeight === 'bold' ? 'bold' : 'normal';
  const fontStyle = text.fontStyle === 'italic' ? 'italic' : 'normal';
  return {
    scaledFontSize,
    fontString: buildTextFontString({ fontFamily: text.fontFamily, fontWeight, fontStyle, scaledFontSize }),
    letterSpacing: text.letterSpacing ?? d.letterSpacing,
    lineHeightPx: scaledFontSize * (text.lineHeight ?? d.lineHeight),
    fontSizeRatio: fontSize / d.fontSize,
    stageScale: canvasHeight / REFERENCE_STAGE_HEIGHT,
    textAlign: text.textAlign,
    textDecoration: text.textDecoration ?? 'none',
  };
}

export function measureTextLayout(text: TextLayoutParams, canvasHeight: number, ctx: TextCanvasContext): MeasuredTextLayout {
  const resolved = resolveTextLayout(text, canvasHeight);
  const lines = text.content.split('\n');
  ctx.save();
  ctx.font = resolved.fontString;
  ctx.textBaseline = 'middle';
  setCanvasLetterSpacing(ctx, resolved.letterSpacing);
  const lineMetrics = lines.map((line) => ctx.measureText(line));
  ctx.restore();
  return { ...resolved, lines, lineMetrics, block: measureTextBlock(lineMetrics, resolved.lineHeightPx) };
}

export function drawMeasuredTextLayout(a: {
  ctx: TextCanvasContext;
  layout: MeasuredTextLayout;
  textColor: string;
  background?: ResolvedTextBackgroundLike | null;
  backgroundColor?: string;
  textBaseline?: CanvasTextBaseline;
}): void {
  const { ctx, layout, textColor, background, backgroundColor, textBaseline = 'middle' } = a;
  ctx.font = layout.fontString;
  ctx.textAlign = layout.textAlign;
  ctx.textBaseline = textBaseline;
  ctx.fillStyle = textColor;
  setCanvasLetterSpacing(ctx, layout.letterSpacing);

  if (background?.enabled && backgroundColor && backgroundColor !== 'transparent' && layout.lines.length > 0) {
    const rect = getTextBackgroundRect({
      textAlign: layout.textAlign,
      block: layout.block,
      background: { ...background, color: backgroundColor },
      fontSizeRatio: layout.fontSizeRatio,
      stageScale: layout.stageScale,
    });
    if (rect) {
      const p = Math.min(CORNER_RADIUS_MAX, Math.max(CORNER_RADIUS_MIN, background.cornerRadius)) / 100;
      const radius = (Math.min(rect.width, rect.height) / 2) * p;
      ctx.fillStyle = backgroundColor;
      ctx.beginPath();
      ctx.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
      ctx.fill();
      ctx.fillStyle = textColor;
    }
  }

  for (let i = 0; i < layout.lines.length; i++) {
    const lineY = i * layout.lineHeightPx - layout.block.visualCenterOffset;
    ctx.fillText(layout.lines[i]!, 0, lineY);
    drawTextDecoration({
      ctx,
      textDecoration: layout.textDecoration,
      lineWidth: layout.lineMetrics[i]!.width,
      lineY,
      metrics: layout.lineMetrics[i]!,
      scaledFontSize: layout.scaledFontSize,
      textAlign: layout.textAlign,
    });
  }
}
