// Ported from opencut-classic (pinned cf5e79e9) apps/web/src/services/renderer/canvas-renderer.ts, reduced to a 2D canvas: no wasm compositor, no frame descriptor. The frame comes from the decoder.
// MIT, Copyright 2025-2026 OpenCut. See licenses/opencut-classic/README.md.
import type { DecodedFrame } from '../playback/decoder';
import type { AnyBaseNode } from './nodes/base-node';
import { resolveActive } from './resolve';
import { VideoNode } from './nodes/video-node';

export type FrameProvider = (assetId: string, localTime: number) => Promise<DecodedFrame | null>;

/** Draw `frame` contained (letterboxed) in the canvas. */
export function drawContained(ctx: CanvasRenderingContext2D, frame: DecodedFrame, cw: number, ch: number): void {
  const scale = Math.min(cw / frame.width, ch / frame.height);
  const w = frame.width * scale;
  const h = frame.height * scale;
  frame.draw(ctx, (cw - w) / 2, (ch - h) / 2, w, h);
}

export class CanvasRenderer {
  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly frames: FrameProvider,
  ) {}

  /** Render `time` (ticks). Resolves true when a frame was drawn; the canvas is cleared when none is. */
  async render(node: AnyBaseNode, time: number): Promise<boolean> {
    const ctx = this.canvas.getContext('2d');
    if (ctx === null) return false;
    const active = resolveActive(node, time);
    const frame = active instanceof VideoNode ? await this.frames(active.params.assetId, active.resolved?.localTime ?? 0) : null;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (frame === null) return false;
    try {
      drawContained(ctx, frame, this.canvas.width, this.canvas.height);
    } finally {
      frame.close();
    }
    return true;
  }
}
