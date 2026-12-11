// Export video (E4-T03c, A-E4-5; E6-T01d): draws every frame with the shared scene graph (`RE/render/`, as the preview does) on an OffscreenCanvas and hands the RGBA bytes to `write`.
// Each frame is the exact source frame (`frameAt`, no playback clock); gaps are black; at most one frame buffer is alive, below RENDER_MAX_IN_FLIGHT.
import { TICKS_PER_SECOND, type EditorFps, type EditorProject, type RenderTarget } from '@kine/schema';
import { openMediabunny, type ClipSource, type DecodedFrame, type OpenSource } from '../playback/decoder';
import { drawFrame, type ImageBitmapLike } from '../render/draw';
import { loadImageBitmap } from '../render/image-source';
import { buildRenderScene } from '../render/scene';
import { frameTicks } from './frames';

/** Decodes a source frame; `image`, when set, loads a still (the original file). Without it stills are skipped. */
export type FrameAt = ((assetId: string, localSeconds: number) => Promise<DecodedFrame | null>) & { image?: (assetId: string) => Promise<ImageBitmapLike | null> };

/** Sources read the original file (`?v=original`, 03 §7), not the proxy the preview plays. */
export const originalUrl = (projectId: string, assetId: string): string => `app-media://p/${projectId}/${assetId}?v=original`;

export interface ExportSources {
  source(assetId: string): Promise<ClipSource>;
  frameAt: FrameAt;
  dispose(): void;
}

export function createExportSources(projectId: string, open: OpenSource = openMediabunny): ExportSources {
  const opened = new Map<string, Promise<ClipSource>>();
  const source = (assetId: string): Promise<ClipSource> => {
    let p = opened.get(assetId);
    if (p === undefined) opened.set(assetId, (p = open(originalUrl(projectId, assetId))));
    return p;
  };
  const frameAt: FrameAt = Object.assign(async (assetId: string, s: number) => (await source(assetId)).frame(s), {
    image: (assetId: string) => loadImageBitmap(`app-media://p/${projectId}/${assetId}`),
  });
  return {
    source,
    frameAt,
    dispose: () => {
      for (const p of opened.values()) void p.then((s) => s.dispose(), () => undefined);
      opened.clear();
    },
  };
}

export async function renderVideo(
  project: EditorProject,
  target: RenderTarget,
  frameAt: FrameAt,
  write: (rgba: ArrayBuffer) => Promise<void>,
  signal: AbortSignal,
  onFrame?: (done: number, total: number) => void,
  createCanvas: (w: number, h: number) => OffscreenCanvas = (w, h) => new OffscreenCanvas(w, h),
): Promise<void> {
  const canvas = createCanvas(target.width, target.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D | null;
  if (ctx === null) throw new Error('2D canvas unavailable');
  const scene = buildRenderScene(project);
  const stage = { width: target.width, height: target.height };
  const sources = {
    frame: (assetId: string, localTicks: number) => frameAt(assetId, localTicks / TICKS_PER_SECOND),
    image: async (assetId: string) => (frameAt.image ? frameAt.image(assetId) : null),
  };
  for (let i = 0; i < target.durationFrames; i++) {
    signal.throwIfAborted();
    await drawFrame(ctx as unknown as CanvasRenderingContext2D, scene, frameTicks(i, target.fps as EditorFps), stage, sources);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fillStyle = 'black'; // gaps are black, not a themed colour
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.globalCompositeOperation = 'source-over';
    const rgba = ctx.getImageData(0, 0, target.width, target.height).data.buffer as ArrayBuffer;
    await write(rgba);
    onFrame?.(i + 1, target.durationFrames);
  }
}
