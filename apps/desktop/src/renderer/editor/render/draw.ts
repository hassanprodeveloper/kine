// The 2D compositor: draws every node active at a time, bottom to top, with transform and opacity (A-E6-3). Preview and export both call it. Ported in shape from opencut-classic (pinned cf5e79e9) services/renderer/canvas-renderer.ts and text-node.ts renderTextToContext (save, transform, alpha, draw, restore).
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { DecodedFrame } from '../playback/decoder';
import { containRect, nodeMatrix, stageScale, type Stage } from './geometry';
import { ImageNode } from './nodes/image-node';
import type { AnyBaseNode } from './nodes/base-node';
import { GraphicNode } from './nodes/graphic-node';
import { STICKER_BOX_SIZE, StickerNode } from './nodes/sticker-node';
import { TextNode, renderTextToContext } from './nodes/text-node';
import { VideoNode } from './nodes/video-node';
import { DEFAULT_GRAPHIC_SOURCE_SIZE } from './graphics';
import { resolveFrame } from './resolve';

export interface ImageBitmapLike {
  width: number;
  height: number;
}

export interface RenderSources {
  frame(assetId: string, localTicks: number): Promise<DecodedFrame | null>;
  image(assetId: string): Promise<ImageBitmapLike | null>;
}

type Source =
  | { kind: 'frame'; frame: DecodedFrame }
  | { kind: 'image'; bitmap: ImageBitmapLike }
  /** A graphic or sticker source canvas drawn into a square box of `size` reference pixels. */
  | { kind: 'canvas'; canvas: OffscreenCanvas; size: number }
  | { kind: 'text'; node: TextNode };

/** Clear `ctx`, then draw every active node bottom to top. Resolves the element ids drawn. Decoded frames are closed also when drawing throws. */
export async function drawFrame(
  ctx: CanvasRenderingContext2D,
  root: AnyBaseNode,
  time: number,
  stage: Stage,
  sources: RenderSources,
): Promise<{ drawn: string[] }> {
  const nodes = resolveFrame(root, time);
  const loaded: Array<Source | null> = [];
  try {
    for (const node of nodes) {
      const localTime = node.resolved?.localTime ?? 0;
      if (node instanceof VideoNode) {
        const frame = await sources.frame(node.params.assetId, localTime);
        loaded.push(frame === null ? null : { kind: 'frame', frame });
      } else if (node instanceof ImageNode) {
        const bitmap = await sources.image(node.params.assetId);
        loaded.push(bitmap === null ? null : { kind: 'image', bitmap });
      } else if (node instanceof GraphicNode) loaded.push({ kind: 'canvas', canvas: node.getSource(), size: DEFAULT_GRAPHIC_SOURCE_SIZE });
      else if (node instanceof StickerNode) {
        const canvas = node.getSource();
        loaded.push(canvas === null ? null : { kind: 'canvas', canvas, size: STICKER_BOX_SIZE });
      } else if (node instanceof TextNode) loaded.push({ kind: 'text', node });
      else loaded.push(null);
    }
    ctx.clearRect(0, 0, stage.width, stage.height);
    const drawn: string[] = [];
    nodes.forEach((node, i) => {
      const src = loaded[i];
      if (src == null) return;
      if (src.kind === 'text') {
        renderTextToContext(src.node, ctx, stage);
        drawn.push(node.params.elementId);
        return;
      }
      const box =
        src.kind === 'canvas'
          ? { width: src.size * stageScale(stage.height), height: src.size * stageScale(stage.height) }
          : containRect(
              src.kind === 'frame' ? src.frame.width : src.bitmap.width,
              src.kind === 'frame' ? src.frame.height : src.bitmap.height,
              stage.width,
              stage.height,
            );
      const m = nodeMatrix(node.params.transform, stage);
      ctx.save();
      try {
        ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
        ctx.globalAlpha = node.params.opacity;
        if (src.kind === 'frame') src.frame.draw(ctx, -box.width / 2, -box.height / 2, box.width, box.height);
        else if (src.kind === 'canvas') ctx.drawImage(src.canvas, -box.width / 2, -box.height / 2, box.width, box.height);
        else ctx.drawImage(src.bitmap as unknown as CanvasImageSource, -box.width / 2, -box.height / 2, box.width, box.height);
      } finally {
        ctx.restore();
      }
      drawn.push(node.params.elementId);
    });
    return { drawn };
  } finally {
    for (const src of loaded) if (src?.kind === 'frame') src.frame.close();
  }
}
