// Clip filmstrip frames (E1-T03, DL-134 (4)): mediabunny decodes one frame per slot; every failure falls back to the poster.
// mediabunny 1.66.5 API (apps/desktop/node_modules/mediabunny/dist/modules/src), read from the .d.ts:
//   input.d.ts:21-33   InputOptions { formats, source }       input.d.ts:72   new Input(options)
//   input-format.d.ts:256  ALL_FORMATS                         source.d.ts:233 new UrlSource(url)
//   input.d.ts:138     input.getPrimaryVideoTrack()            input.d.ts:161  input.dispose()
//   media-sink.d.ts:192-216 CanvasSinkOptions { width?, height?, fit? }   media-sink.d.ts:253-255 new CanvasSink(track, options)
//   media-sink.d.ts:286 canvasesAtTimestamps(timestamps in seconds) yields WrappedCanvas | null   media-sink.d.ts:179 WrappedCanvas { canvas }
import { ALL_FORMATS, CanvasSink, Input, UrlSource } from 'mediabunny';
import { posterUrl, videoUrl } from './url';

export interface ThumbRequest {
  projectId: string;
  assetId: string;
  /** Seconds of source in the clip, after the trim. */
  durationSec: number;
  /** Seconds of source skipped at the start. */
  trimStartSec: number;
  slots: number;
  /** Frame height in px (the track height). */
  height: number;
}

/** The source time of each slot: the middle of its share of the clip, in seconds. */
export function frameTimes(durationSec: number, slots: number, trimStartSec = 0): number[] {
  if (slots <= 0 || !(durationSec > 0)) return [];
  return Array.from({ length: slots }, (_, i) => trimStartSec + ((i + 0.5) * durationSec) / slots);
}

export type FrameDecoder = (url: string, times: number[], height: number) => Promise<string[]>;

/** Decodes `times` of `url` into image URLs; throws on any failure (the caller falls back). */
export const decodeFrames: FrameDecoder = async (url, times, height) => {
  if (typeof VideoDecoder === 'undefined') throw new Error('VideoDecoder is not available');
  const input = new Input({ source: new UrlSource(url), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (track === null) throw new Error('no video track');
    if (!(await track.canDecode())) throw new Error('the video track cannot be decoded');
    const sink = new CanvasSink(track, { height });
    const out: string[] = [];
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      if (wrapped === null) throw new Error('no frame');
      const c = wrapped.canvas;
      if (c instanceof HTMLCanvasElement) out.push(c.toDataURL('image/jpeg', 0.7));
      else {
        const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.7 });
        out.push(URL.createObjectURL(blob));
      }
    }
    if (out.length !== times.length) throw new Error('missing frames');
    return out;
  } finally {
    input.dispose();
  }
};

const cache = new Map<string, Promise<string[]>>();

export function clearThumbnailCache(): void {
  cache.clear();
}

/** One image URL per slot: decoded frames, or the poster in every slot when decoding fails. Never throws. Cached per asset and size. */
export function loadThumbnails(req: ThumbRequest, decode: FrameDecoder = decodeFrames): Promise<string[]> {
  const poster = Array.from({ length: Math.max(0, req.slots) }, () => posterUrl(req.projectId, req.assetId));
  if (poster.length === 0) return Promise.resolve([]);
  const key = [req.projectId, req.assetId, req.slots, req.height, req.trimStartSec, req.durationSec].join('|');
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const times = frameTimes(req.durationSec, req.slots, req.trimStartSec);
  const p = decode(videoUrl(req.projectId, req.assetId), times, req.height).then(
    (urls) => (urls.length === poster.length ? urls : poster),
    () => poster
  );
  cache.set(key, p);
  return p;
}
