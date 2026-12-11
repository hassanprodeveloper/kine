// Text block geometry and decoration. Ported from opencut-classic (pinned cf5e79e9) apps/web/src/text/{layout,background,typography}.ts; DEFAULTS read from defaultTextStyle (A-E6-1); the stage ratio on padding and offset is Kine's (A-E6-T01c-1).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle } from '@kine/schema';

export type TextAlign = 'left' | 'center' | 'right';

/** Higher value: smaller font size (upstream typography.ts). */
export const FONT_SIZE_SCALE_REFERENCE = 90;
export const MIN_FONT_SIZE = 5;
export const MAX_FONT_SIZE = 300;
export const CORNER_RADIUS_MIN = 0;
export const CORNER_RADIUS_MAX = 100;

export interface TextBackground {
  enabled: boolean;
  color: string;
  cornerRadius?: number;
  paddingX?: number;
  paddingY?: number;
  offsetX?: number;
  offsetY?: number;
}

interface TextRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TextBlockMeasurement {
  visualCenterOffset: number;
  height: number;
  maxWidth: number;
}

export type TextCanvasContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const TEXT_DECORATION_THICKNESS_RATIO = 0.07;
const STRIKETHROUGH_VERTICAL_RATIO = 0.35;

export function setCanvasLetterSpacing(ctx: TextCanvasContext, letterSpacingPx: number): void {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${letterSpacingPx}px`;
}

const metricAscent = (m: TextMetrics, fallback: number): number => m.actualBoundingBoxAscent ?? fallback * 0.8;
const metricDescent = (m: TextMetrics, fallback: number): number => m.actualBoundingBoxDescent ?? fallback * 0.2;

export function measureTextBlock(lineMetrics: TextMetrics[], lineHeightPx: number): TextBlockMeasurement {
  let maxWidth = 0;
  for (const m of lineMetrics) maxWidth = Math.max(maxWidth, m.width);
  const lineCount = lineMetrics.length;
  return { visualCenterOffset: ((lineCount - 1) * lineHeightPx) / 2, height: lineCount * lineHeightPx, maxWidth };
}

function textRect(textAlign: TextAlign, block: TextBlockMeasurement): TextRect {
  const left = { left: 0, right: -block.maxWidth, center: -block.maxWidth / 2 }[textAlign];
  return { left, top: -block.height / 2, width: block.maxWidth, height: block.height };
}

const backgroundVisible = (b: TextBackground): boolean => b.enabled && Boolean(b.color) && b.color !== 'transparent';

/** The background box around the block. Padding scales with the font ratio and the stage scale; offset with the stage scale. */
export function getTextBackgroundRect(args: {
  textAlign: TextAlign;
  block: TextBlockMeasurement;
  background: TextBackground;
  fontSizeRatio?: number;
  stageScale?: number;
}): TextRect | null {
  const { textAlign, block, background, fontSizeRatio = 1, stageScale = 1 } = args;
  if (!backgroundVisible(background)) return null;
  const d = defaultTextStyle().background;
  const rect = textRect(textAlign, block);
  const paddingX = (background.paddingX ?? d.paddingX) * fontSizeRatio * stageScale;
  const paddingY = (background.paddingY ?? d.paddingY) * fontSizeRatio * stageScale;
  const offsetX = (background.offsetX ?? d.offsetX) * stageScale;
  const offsetY = (background.offsetY ?? d.offsetY) * stageScale;
  return {
    left: rect.left - paddingX + offsetX,
    top: rect.top - paddingY + offsetY,
    width: rect.width + paddingX * 2,
    height: rect.height + paddingY * 2,
  };
}

/** The text block united with its background box. */
export function getTextVisualRect(args: {
  textAlign: TextAlign;
  block: TextBlockMeasurement;
  background: TextBackground;
  fontSizeRatio?: number;
  stageScale?: number;
}): TextRect {
  const rect = textRect(args.textAlign, args.block);
  const bg = getTextBackgroundRect(args);
  if (!bg) return rect;
  const left = Math.min(rect.left, bg.left);
  const top = Math.min(rect.top, bg.top);
  const right = Math.max(rect.left + rect.width, bg.left + bg.width);
  const bottom = Math.max(rect.top + rect.height, bg.top + bg.height);
  return { left, top, width: right - left, height: bottom - top };
}

export function drawTextDecoration(args: {
  ctx: TextCanvasContext;
  textDecoration: string;
  lineWidth: number;
  lineY: number;
  metrics: TextMetrics;
  scaledFontSize: number;
  textAlign: CanvasTextAlign;
}): void {
  const { ctx, textDecoration, lineWidth, lineY, metrics, scaledFontSize, textAlign } = args;
  if (textDecoration === 'none' || !textDecoration) return;
  const thickness = Math.max(1, scaledFontSize * TEXT_DECORATION_THICKNESS_RATIO);
  const ascent = metricAscent(metrics, scaledFontSize);
  const descent = metricDescent(metrics, scaledFontSize);
  let xStart = -lineWidth / 2;
  if (textAlign === 'left') xStart = 0;
  if (textAlign === 'right') xStart = -lineWidth;
  if (textDecoration === 'underline') ctx.fillRect(xStart, lineY + descent + thickness, lineWidth, thickness);
  if (textDecoration === 'line-through') ctx.fillRect(xStart, lineY - (ascent - descent) * STRIKETHROUGH_VERTICAL_RATIO, lineWidth, thickness);
}
