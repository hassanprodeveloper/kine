import { beforeEach, describe, expect, it } from 'vitest';
import { clearThumbnailCache, frameTimes, loadThumbnails, type ThumbRequest } from './thumbnails';
import { posterUrl } from './url';

const req: ThumbRequest = { projectId: 'p1', assetId: 'a1', durationSec: 2, trimStartSec: 0, slots: 4, height: 64 };

beforeEach(() => clearThumbnailCache());

describe('thumbnail contract (A-E1-7)', () => {
  it('samples the middle of each slot, after the trim', () => {
    expect(frameTimes(2, 4)).toEqual([0.25, 0.75, 1.25, 1.75]);
    expect(frameTimes(2, 2, 10)).toEqual([10.5, 11.5]);
    expect(frameTimes(0, 3)).toEqual([]);
    expect(frameTimes(2, 0)).toEqual([]);
  });
  it('asks the decoder for those times at the track height', async () => {
    let seen: { times: number[]; height: number } | null = null;
    const urls = await loadThumbnails(req, async (_u, times, height) => {
      seen = { times, height };
      return times.map((t) => `frame-${t}`);
    });
    expect(seen).toEqual({ times: [0.25, 0.75, 1.25, 1.75], height: 64 });
    expect(urls).toEqual(['frame-0.25', 'frame-0.75', 'frame-1.25', 'frame-1.75']);
  });
  it('resolves to the poster in every slot when decoding fails, without throwing', async () => {
    const urls = await loadThumbnails(req, () => Promise.reject(new Error('VideoDecoder is not available')));
    expect(urls).toEqual(Array(4).fill(posterUrl('p1', 'a1')));
  });
  it('falls back to the poster when the decoder returns the wrong count', async () => {
    expect(await loadThumbnails(req, async () => ['x'])).toEqual(Array(4).fill(posterUrl('p1', 'a1')));
  });
  it('caches per asset and size', async () => {
    let calls = 0;
    const dec = async (_u: string, t: number[]) => (calls++, t.map(String));
    await loadThumbnails(req, dec);
    await loadThumbnails(req, dec);
    await loadThumbnails({ ...req, height: 32 }, dec);
    expect(calls).toBe(2);
  });
});
