// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/text-node.ts (TextNode, renderTextToContext). Params carry the Kine text style (A-E6-1); the matrix is the shared node matrix (A-E6-3) and the layout is measured at draw with canvasHeight = stage height; effects dropped; colours and background come from the animated style when keyframes exist (E7-T04a).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { EditorTextStyle } from '@kine/schema';
import { nodeMatrix, type Stage } from '../geometry';
import { measureTextElement } from '../text/measure';
import { drawMeasuredTextLayout } from '../text/primitives';
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

export interface TextNodeParams extends VisualNodeParams {
  content: string;
  style: EditorTextStyle;
}

export class TextNode extends VisualNode<TextNodeParams, ResolvedVisualNodeState> {}

/** Measure, then draw the node centred on its transform (translate, rotate, scale), at its opacity. Restores `ctx`. */
export function renderTextToContext(node: TextNode, ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, stage: Stage): void {
  const { content } = node.params;
  const { style, transform, opacity } = { ...node.params, ...(node.animated ?? {}) };
  const measured = measureTextElement({ content, style, canvasHeight: stage.height, ctx });
  const m = nodeMatrix(transform, stage);
  ctx.save();
  try {
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
    ctx.globalAlpha = opacity;
    drawMeasuredTextLayout({ ctx, layout: measured, textColor: style.color, background: measured.resolvedBackground, backgroundColor: style.background.color });
  } finally {
    ctx.restore();
  }
}
