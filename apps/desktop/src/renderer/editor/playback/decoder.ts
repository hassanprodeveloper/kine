// Decode for the preview (E1-T04): mediabunny 1.66.5 frames and audio of `videoUrl(projectId, assetId)`.
// API read from apps/desktop/node_modules/mediabunny/dist/modules/src/:
//   media-sink.d.ts:139 VideoSampleSink; :150 getSample(timestamp s) → last sample at or before it, null before the first;
//   media-sink.d.ts:348 AudioBufferSink; :368 buffers(start s, end s) → WrappedAudioBuffer in order;
//   source.d.ts:226 UrlSource(url); input.d.ts:72 new Input({ source, formats }); input.d.ts:138,145 getPrimary{Video,Audio}Track.
// The input of the current clip stays open; the next clip's input is opened ahead of the boundary (`preload`).
import { ALL_FORMATS, AudioBufferSink, Input, UrlSource, VideoSampleSink } from 'mediabunny';
import { TICKS_PER_SECOND, type EditorProject } from '@kine/schema';
import { videoUrl } from '../media/url';
import { clipAt, nextClip } from './resolve';

/** A decoded frame the renderer can draw; `close` frees it. */
export interface DecodedFrame {
  draw(context: CanvasRenderingContext2D, dx: number, dy: number, dw: number, dh: number): void;
  width: number;
  height: number;
  close(): void;
}

export interface AudioChunk {
  buffer: AudioBuffer;
  /** Seconds in the source. */
  timestamp: number;
  duration: number;
}

/** One opened asset. `frame` takes seconds in the source. */
export interface ClipSource {
  frame(seconds: number): Promise<DecodedFrame | null>;
  /** Null when the file has no audio track (the clock still runs). */
  audio(fromSeconds: number, toSeconds: number): AsyncIterable<AudioChunk> | null;
  dispose(): void;
}

export type OpenSource = (url: string) => Promise<ClipSource>;

export const openMediabunny: OpenSource = async (url) => {
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  const vt = await input.getPrimaryVideoTrack();
  const at = await input.getPrimaryAudioTrack();
  const vsink = vt === null ? null : new VideoSampleSink(vt);
  const asink = at === null ? null : new AudioBufferSink(at);
  return {
    async frame(seconds) {
      const s = vsink === null ? null : await vsink.getSample(seconds);
      if (s === null) return null;
      return {
        width: s.displayWidth,
        height: s.displayHeight,
        draw: (ctx, dx, dy, dw, dh) => s.draw(ctx, dx, dy, dw, dh),
        close: () => s.close(),
      };
    },
    audio(from, to) {
      if (asink === null) return null;
      const it = asink.buffers(from, to);
      return {
        async *[Symbol.asyncIterator]() {
          for await (const b of it) yield { buffer: b.buffer, timestamp: b.timestamp, duration: b.duration };
        },
      };
    },
    dispose: () => input.dispose(),
  };
};

export class PlaybackDecoder {
  private readonly sources = new Map<string, Promise<ClipSource>>();
  constructor(
    private readonly projectId: string,
    private readonly open: OpenSource = openMediabunny,
  ) {}

  source(assetId: string): Promise<ClipSource> {
    let p = this.sources.get(assetId);
    if (p === undefined) {
      p = this.open(videoUrl(this.projectId, assetId));
      this.sources.set(assetId, p);
    }
    return p;
  }

  /** Open the next clip's input before the boundary. */
  preload(project: EditorProject, t: number): void {
    const next = nextClip(project, t);
    if (next !== null && next.type === 'video') void this.source(next.assetId).catch(() => undefined);
  }

  /** The frame at timeline time `t`, or null (no clip, an image, or no decodable frame). Also preloads the next clip. */
  async frameAt(project: EditorProject, t: number): Promise<DecodedFrame | null> {
    const hit = clipAt(project, t);
    if (hit === null || hit.element.type !== 'video') return null;
    const current = this.source(hit.element.assetId);
    this.preload(project, t);
    const src = await current;
    return src.frame(hit.sourceTime / TICKS_PER_SECOND);
  }

  dispose(): void {
    for (const p of this.sources.values()) void p.then((s) => s.dispose(), () => undefined);
    this.sources.clear();
  }
}
