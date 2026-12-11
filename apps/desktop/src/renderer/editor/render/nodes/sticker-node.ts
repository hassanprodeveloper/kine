// Ported in shape from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/nodes/sticker-node.ts. Upstream loads an image from a URL; Kine resolves the id to a graphic definition and preset params (A-E6-6) and draws its cached source at the 200 x 200 sticker box (A-E6-2). An unknown id gives no source.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import { resolveSticker } from '../stickers/resolver';
import { graphicSourceKey, renderGraphicSource } from './graphic-node';
import { VisualNode, type ResolvedVisualNodeState, type VisualNodeParams } from './visual-node';

/** The sticker box in reference pixels. */
export const STICKER_BOX_SIZE = 200;

export interface StickerNodeParams extends VisualNodeParams {
  stickerId: string;
}

export class StickerNode extends VisualNode<StickerNodeParams, ResolvedVisualNodeState> {
  private cachedKey: string | null = null;
  private cachedSource: OffscreenCanvas | null = null;

  /** The graphic canvas, or null when the provider or key is unknown. */
  getSource(): OffscreenCanvas | null {
    const sticker = resolveSticker(this.params.stickerId);
    if (sticker === null) return null;
    const key = graphicSourceKey(sticker.definitionId, sticker.params);
    if (this.cachedSource && this.cachedKey === key) return this.cachedSource;
    this.cachedSource = renderGraphicSource(sticker.definitionId, sticker.params);
    this.cachedKey = key;
    return this.cachedSource;
  }
}
