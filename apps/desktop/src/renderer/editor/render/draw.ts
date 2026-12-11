// The 2D compositor: draws every node active at a time, bottom to top, with transform and opacity (A-E6-3). Preview and export both call it. Ported in shape from opencut-classic (pinned cf5e79e9) services/renderer/canvas-renderer.ts and text-node.ts renderTextToContext (save, transform, alpha, draw, restore).
// Masks (E7-T03a, A-E7-5, A-E7-7, A-E7-8) follow opencut-classic compositor/frame-descriptor.ts buildMaskArtifacts on the canvas path: the first mask only, feather by blur, stroke layer on top.
// Effects, effect layers and the background (E7-T02b, A-E7-5, A-E7-6) follow opencut-classic compositor/frame-descriptor.ts and scene-builder.ts on the canvas path.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { DecodedFrame } from '../playback/decoder';
import { canvasFilter, blurSigma } from '../effects/passes';
import { containRect, nodeMatrix, stageScale, type Stage } from './geometry';
import { BackgroundNode } from './nodes/background-node';
import { EffectLayerNode } from './nodes/effect-layer-node';
import { ImageNode } from './nodes/image-node';
import type { AnyBaseNode } from './nodes/base-node';
import { GraphicNode } from './nodes/graphic-node';
import { STICKER_BOX_SIZE, StickerNode } from './nodes/sticker-node';
import { TextNode, renderTextToContext } from './nodes/text-node';
import { VideoNode } from './nodes/video-node';
import { DEFAULT_GRAPHIC_SOURCE_SIZE } from './graphics';
import { resolveFrame } from './resolve';
import { featherFilter } from '../masks/feather';
import { placeInBox } from '../masks/geometry';
import { masksRegistry } from '../masks';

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

/** A stage-size scratch canvas for effect passes. */
export interface LayerCanvas {
  width: number;
  height: number;
  getContext(kind: '2d'): CanvasRenderingContext2D | null;
}
export interface DrawOptions {
  /** Default `new OffscreenCanvas(w, h)`. Layers are reused across frames per stage size. */
  createLayer?: (width: number, height: number) => LayerCanvas;
}

const layerCache = new WeakMap<(w: number, h: number) => LayerCanvas, Map<string, LayerCanvas[]>>();
const defaultCreateLayer = (w: number, h: number): LayerCanvas => new OffscreenCanvas(w, h) as unknown as LayerCanvas;

function layerContext(layer: LayerCanvas): CanvasRenderingContext2D {
  const c = layer.getContext('2d');
  if (c === null) throw new Error('no 2d context for the effect layer');
  return c;
}

/** Draw `layer` onto `ctx` through `filter`, at identity and full opacity, then reset the filter. */
function drawFiltered(ctx: CanvasRenderingContext2D, layer: LayerCanvas, filter: string): void {
  ctx.save();
  try {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.filter = filter;
    ctx.drawImage(layer as unknown as CanvasImageSource, 0, 0);
    ctx.filter = 'none';
  } finally {
    ctx.restore();
  }
}

/** Clear `ctx`, then draw every active node bottom to top. Resolves the element ids drawn (background nodes are not listed). Decoded frames are closed also when drawing throws. */
export async function drawFrame(
  ctx: CanvasRenderingContext2D,
  root: AnyBaseNode,
  time: number,
  stage: Stage,
  sources: RenderSources,
  options: DrawOptions = {},
): Promise<{ drawn: string[] }> {
  const nodes = resolveFrame(root, time);
  const loaded: Array<Source | null> = [];
  const frames = new Map<string, Promise<DecodedFrame | null>>(); // one decode per asset and time
  const opened: Array<Promise<DecodedFrame | null>> = [];
  const images = new Map<string, Promise<ImageBitmapLike | null>>();
  const getFrame = (assetId: string, localTime: number) => {
    const key = `${assetId}@${localTime}`;
    let p = frames.get(key);
    if (p === undefined) {
      p = sources.frame(assetId, localTime);
      frames.set(key, p);
      opened.push(p);
    }
    return p;
  };
  const getImage = (assetId: string) => {
    let p = images.get(assetId);
    if (p === undefined) {
      p = sources.image(assetId);
      images.set(assetId, p);
    }
    return p;
  };
  const createLayer = options.createLayer ?? defaultCreateLayer;
  const layers: LayerCanvas[] = [];
  const takeLayer = (): CanvasRenderingContext2D => {
    let bySize = layerCache.get(createLayer);
    if (bySize === undefined) layerCache.set(createLayer, (bySize = new Map()));
    const key = `${stage.width}x${stage.height}`;
    const pool = bySize.get(key) ?? [];
    bySize.set(key, pool);
    const layer = pool[layers.length] ?? (pool[layers.length] = createLayer(stage.width, stage.height));
    layers.push(layer);
    const lc = layerContext(layer);
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.clearRect(0, 0, stage.width, stage.height);
    return lc;
  };
  try {
    for (const node of nodes) {
      const localTime = node.resolved?.localTime ?? 0;
      node.resolveAnimation(Math.max(0, time - node.params.startTime)); // keys are ticks from the element start (A-E7-9)
      if (node instanceof BackgroundNode) {
        const p = node.params;
        if (p.kind === 'color') loaded.push(null);
        else if (p.source === 'video') {
          const frame = await getFrame(p.assetId, localTime);
          loaded.push(frame === null ? null : { kind: 'frame', frame });
        } else {
          const bitmap = await getImage(p.assetId);
          loaded.push(bitmap === null ? null : { kind: 'image', bitmap });
        }
      } else if (node instanceof VideoNode) {
        const frame = await getFrame(node.params.assetId, localTime);
        loaded.push(frame === null ? null : { kind: 'frame', frame });
      } else if (node instanceof ImageNode) {
        const bitmap = await getImage(node.params.assetId);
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

    /** The element's box in stage pixels before its transform; null for text, which sizes itself. */
    const boxFor = (src: Source): { width: number; height: number } | null =>
      src.kind === 'text'
        ? null
        : src.kind === 'canvas'
          ? { width: src.size * stageScale(stage.height), height: src.size * stageScale(stage.height) }
          : containRect(
              src.kind === 'frame' ? src.frame.width : src.bitmap.width,
              src.kind === 'frame' ? src.frame.height : src.bitmap.height,
              stage.width,
              stage.height,
            );

    const drawNode = (target: CanvasRenderingContext2D, node: (typeof nodes)[number], src: Source): void => {
      if (src.kind === 'text') {
        renderTextToContext(src.node, target, stage);
        return;
      }
      const box = boxFor(src)!;
      const m = nodeMatrix(node.animated?.transform ?? node.params.transform, stage);
      target.save();
      try {
        target.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
        target.globalAlpha = node.animated?.opacity ?? node.params.opacity;
        if (src.kind === 'frame') src.frame.draw(target, -box.width / 2, -box.height / 2, box.width, box.height);
        else if (src.kind === 'canvas') target.drawImage(src.canvas, -box.width / 2, -box.height / 2, box.width, box.height);
        else target.drawImage(src.bitmap as unknown as CanvasImageSource, -box.width / 2, -box.height / 2, box.width, box.height);
      } finally {
        target.restore();
      }
    };

    /** Element (with effects) into layers, clipped by `masks[0]` (destination-in, or destination-out when inverted), drawn onto ctx, then the stroke on top. Resolves false when the mask is inactive. */
    const drawMasked = (node: (typeof nodes)[number], src: Source, filter: string): boolean => {
      const mask = node.params.masks?.[0];
      const box = boxFor(src);
      if (mask === undefined || box === null) return false;
      const def = masksRegistry.get(mask.type);
      const params = mask.params as never;
      if (def.isActive?.(params) === false) return false;
      const m = nodeMatrix(node.animated?.transform ?? node.params.transform, stage);
      const inBox = (target: CanvasRenderingContext2D, fn: () => void): void => {
        target.save();
        try {
          placeInBox(target, m, box);
          fn();
        } finally {
          target.restore();
        }
      };
      drawNode(takeLayer(), node, src);
      let result = layers[0]!;
      if (filter !== 'none') {
        const fx = takeLayer();
        drawFiltered(fx, result, filter);
        result = layers[1]!;
      }
      const rc = layerContext(result);
      const mc = takeLayer();
      const maskLayer = layers[layers.length - 1]!;
      inBox(mc, () => def.drawMask(mc, params, box, stage));
      // A split mask feathers analytically (a gradient), so it takes no blur.
      const blur = mask.type === 'split' ? 'none' : featherFilter(mask.params.feather, stage.height);
      rc.save();
      try {
        rc.setTransform(1, 0, 0, 1, 0, 0);
        rc.globalAlpha = 1;
        rc.globalCompositeOperation = mask.params.inverted ? 'destination-out' : 'destination-in';
        if (blur !== 'none') rc.filter = blur;
        rc.drawImage(maskLayer as unknown as CanvasImageSource, 0, 0);
      } finally {
        rc.restore();
      }
      drawFiltered(ctx, result, 'none');
      if (mask.params.strokeWidth > 0) {
        const sc = takeLayer();
        inBox(sc, () => def.drawStroke(sc, params, box, stage));
        drawFiltered(ctx, layers[layers.length - 1]!, 'none');
      }
      return true;
    };

    const drawBackground = (node: BackgroundNode, src: Source | null): void => {
      const p = node.params;
      if (p.kind === 'color') {
        ctx.save();
        try {
          ctx.fillStyle = p.color;
          ctx.fillRect(0, 0, stage.width, stage.height);
        } finally {
          ctx.restore();
        }
        return;
      }
      if (src === null || (src.kind !== 'frame' && src.kind !== 'image')) return;
      const w = src.kind === 'frame' ? src.frame.width : src.bitmap.width;
      const h = src.kind === 'frame' ? src.frame.height : src.bitmap.height;
      const k = Math.max(stage.width / w, stage.height / h); // cover
      const bw = w * k;
      const bh = h * k;
      ctx.save();
      try {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.filter = `blur(${Math.round(blurSigma(p.intensity, stage.height) * 1000) / 1000}px)`;
        if (src.kind === 'frame') src.frame.draw(ctx, (stage.width - bw) / 2, (stage.height - bh) / 2, bw, bh);
        else ctx.drawImage(src.bitmap as unknown as CanvasImageSource, (stage.width - bw) / 2, (stage.height - bh) / 2, bw, bh);
        ctx.filter = 'none';
      } finally {
        ctx.restore();
      }
    };

    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]!;
      const src = loaded[i] ?? null;
      layers.length = 0;
      if (node instanceof BackgroundNode) {
        drawBackground(node, src);
        continue;
      }
      if (node instanceof EffectLayerNode) {
        const filter = canvasFilter([{ id: node.params.elementId, type: node.params.effectType, params: node.params.params, enabled: true }], stage.height);
        const lc = takeLayer();
        lc.drawImage(ctx.canvas as unknown as CanvasImageSource, 0, 0);
        ctx.clearRect(0, 0, stage.width, stage.height);
        drawFiltered(ctx, layers[0]!, filter);
        drawn.push(node.params.elementId);
        continue;
      }
      if (src === null) continue;
      const filter = canvasFilter(node.animated?.effects ?? node.params.effects, stage.height);
      if (drawMasked(node, src, filter)) {
        // drawn through the mask
      } else if (filter === 'none') drawNode(ctx, node, src);
      else {
        const lc = takeLayer();
        drawNode(lc, node, src);
        drawFiltered(ctx, layers[0]!, filter);
      }
      drawn.push(node.params.elementId);
    }
    return { drawn };
  } finally {
    for (const p of opened) {
      try {
        (await p)?.close();
      } catch {
        // a failed decode has nothing to close
      }
    }
  }
}
