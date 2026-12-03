import { describe, expect, it } from 'vitest';
import type { EngineContext } from '../modules';
import type { HandlerCtx } from '../commands/define';
import { query } from './export-formats';

const ctx = (available: boolean): HandlerCtx => {
  const media = { status: () => (available ? { available: true } : { available: false, reason: 'x' }) };
  const mediaExport = {
    checkEncoders: async () => [
      { format: 'mp4_h264', available: false, reason: 'encoder_unavailable' },
      { format: 'mp4_h265', available: true },
      { format: 'mov_prores_422', available: true },
      { format: 'mov_prores_422_hq', available: true },
    ],
  };
  return { client: { id: 'c', permissions: [] }, now: 1, engine: { get: (k: string) => ({ media, mediaExport })[k as 'media'] } as unknown as EngineContext };
};

describe('export.formats', () => {
  it('reports checkEncoders results plus the two timeline formats, valid against the result schema', async () => {
    const r = await query.handle(ctx(true), {});
    expect(query.result.safeParse(r).success).toBe(true);
    expect(r.formats).toEqual([
      { format: 'mp4_h264', available: false, reason: 'encoder_unavailable' },
      { format: 'mp4_h265', available: true },
      { format: 'mov_prores_422', available: true },
      { format: 'mov_prores_422_hq', available: true },
      { format: 'edl', available: true },
      { format: 'fcpxml', available: true },
    ]);
  });
  it('without ffmpeg every clip format is unavailable, timelines stay available', async () => {
    const r = await query.handle(ctx(false), {});
    expect(r.formats.filter((f) => f.available).map((f) => f.format)).toEqual(['edl', 'fcpxml']);
  });
});
