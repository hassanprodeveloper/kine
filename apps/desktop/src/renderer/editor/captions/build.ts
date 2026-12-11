// Caption text element builder (E8-T02a, A-E8-6). Ported from opencut-classic (pinned cf5e79e9) apps/web/src/subtitles/build-subtitle-text-element.ts.
// Changed: measuring uses RE/render/text (A-E6-2, reference stage height 1080), the result is a Kine `text` element with `style` and `transform`, and times are frame-snapped ticks.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { defaultTextStyle, snapToFrame, TICKS_PER_SECOND, ticksPerFrame, type EditorElement, type EditorFps, type EditorTextStyle } from '@kine/schema';
import { FONT_SIZE_SCALE_REFERENCE, setCanvasLetterSpacing, type TextBackground } from '../render/text/layout';
import { getTextMeasurementContext, measureTextElement } from '../render/text/measure';
import { clampFontSize, resolveTextLayout } from '../render/text/primitives';
import { REFERENCE_STAGE_HEIGHT, type Stage } from '../render/geometry';
import type { SubtitlePlacementStyle, SubtitleStyleOverrides } from './subtitles/types';

export const SUBTITLE_MAX_WIDTH_RATIO = 0.8;
export const SUBTITLE_BOTTOM_MARGIN_RATIO = 0.05;
export const SUBTITLE_FONT_SIZE = 5;
export type CaptionPosition = 'bottom' | 'middle' | 'top';
export type CaptionElement = Extract<EditorElement, { type: 'text' }>;

/** The reference stage for a project aspect (width over height): height 1080, width rounded. */
export function referenceStage(aspect: number): Stage {
  return { width: Math.round(REFERENCE_STAGE_HEIGHT * aspect), height: REFERENCE_STAGE_HEIGHT };
}

/** Caption style: upstream `resolveSubtitleStyle` on the Kine style (Arial, size 5, white, centre, bold, background off). */
export function resolveCaptionStyle(style?: SubtitleStyleOverrides): EditorTextStyle {
  const d = defaultTextStyle();
  const fontSize = style?.fontSizeRatioOfPlayHeight != null ? style.fontSizeRatioOfPlayHeight * FONT_SIZE_SCALE_REFERENCE : (style?.fontSize ?? SUBTITLE_FONT_SIZE);
  const bg: Partial<TextBackground> = style?.background ?? {};
  return {
    fontFamily: style?.fontFamily ?? 'Arial',
    fontSize: clampFontSize(fontSize),
    color: style?.color ?? d.color,
    textAlign: style?.textAlign ?? 'center',
    fontWeight: style?.fontWeight ?? 'bold',
    fontStyle: style?.fontStyle ?? 'normal',
    textDecoration: style?.textDecoration ?? 'none',
    letterSpacing: style?.letterSpacing ?? d.letterSpacing,
    lineHeight: style?.lineHeight ?? d.lineHeight,
    background: { ...d.background, enabled: false, ...bg },
  };
}

function wrapText(ctx: ReturnType<typeof getTextMeasurementContext>, text: string, maxWidth: number): string {
  return text
    .trim()
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((paragraph) => {
      const words = paragraph.trim().split(/\s+/);
      if (words[0] === '' || words.length === 0) return '';
      const lines: string[] = [];
      let line = words[0]!;
      for (const word of words.slice(1)) {
        const next = `${line} ${word}`;
        if (ctx.measureText(next).width <= maxWidth) line = next;
        else {
          lines.push(line);
          line = word;
        }
      }
      lines.push(line);
      return lines.join('\n');
    })
    .join('\n');
}

export interface CaptionLayout {
  content: string;
  x: number;
  y: number;
}

/** Wrap `text` at 80 % of the stage (or the explicit margins) and place it; x and y are reference pixels from the stage centre, +y down. */
export function layoutCaption(args: { text: string; style: EditorTextStyle; stage: Stage; placement?: SubtitlePlacementStyle }): CaptionLayout {
  const { text, style, stage } = args;
  const placement = { verticalAlign: 'bottom' as CaptionPosition, ...args.placement };
  const leftRatio = placement.marginLeftRatio ?? 0;
  const rightRatio = placement.marginRightRatio ?? 0;
  const maxWidth = leftRatio > 0 || rightRatio > 0 ? Math.max(0, stage.width * (1 - leftRatio - rightRatio)) : stage.width * SUBTITLE_MAX_WIDTH_RATIO;
  const ctx = getTextMeasurementContext();
  const layout = resolveTextLayout({ content: text, ...style }, stage.height);
  ctx.save();
  ctx.font = layout.fontString;
  setCanvasLetterSpacing(ctx, layout.letterSpacing);
  const content = wrapText(ctx, text, maxWidth);
  ctx.restore();
  const { visualRect } = measureTextElement({ content, style, canvasHeight: stage.height, ctx });

  const centerX = stage.width / 2;
  const leftMargin = stage.width * leftRatio;
  const rightMargin = stage.width * rightRatio;
  let x: number;
  if (style.textAlign === 'left') x = leftMargin - visualRect.left - centerX;
  else if (style.textAlign === 'right') x = stage.width - rightMargin - (visualRect.left + visualRect.width) - centerX;
  else x = leftMargin + (stage.width - leftMargin - rightMargin) / 2 - (visualRect.left + visualRect.width / 2) - centerX;

  const margin = stage.height * (placement.marginVerticalRatio ?? SUBTITLE_BOTTOM_MARGIN_RATIO);
  const centerY = stage.height / 2;
  let y: number;
  if (placement.verticalAlign === 'top') y = margin - visualRect.top - centerY;
  else if (placement.verticalAlign === 'middle') y = centerY - (visualRect.top + visualRect.height / 2) - centerY;
  else y = stage.height - margin - (visualRect.top + visualRect.height) - centerY;
  return { content, x, y };
}

export const secondsToTicks = (seconds: number): number => Math.round(seconds * TICKS_PER_SECOND);

/** A caption `text` element for `cue`; times are frame-snapped, at least one frame long. */
export function buildCaptionElement(args: { n: number; cue: { text: string; startTime: number; duration: number; style?: SubtitleStyleOverrides }; stage: Stage; fps: EditorFps }): CaptionElement {
  const { n, cue, stage, fps } = args;
  const style = resolveCaptionStyle(cue.style);
  const { content, x, y } = layoutCaption({ text: cue.text, style, stage, placement: cue.style?.placement });
  const startTime = snapToFrame(secondsToTicks(cue.startTime), fps);
  const endTime = snapToFrame(secondsToTicks(cue.startTime + cue.duration), fps);
  return {
    type: 'text',
    id: `caption-${n}`,
    name: `Caption ${n}`,
    startTime,
    duration: Math.max(ticksPerFrame(fps), endTime - startTime),
    trimStart: 0,
    trimEnd: 0,
    hidden: false,
    origin: 'user',
    content,
    style,
    transform: { x, y, scaleX: 1, scaleY: 1, rotate: 0 },
    opacity: 1,
  };
}
