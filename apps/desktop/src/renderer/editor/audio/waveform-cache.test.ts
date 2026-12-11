import { describe, expect, it, vi } from 'vitest';
import type { EditorWaveform } from '@kine/schema';
import type { ClipSource } from '../playback/decoder';
import { createWaveformCache } from './waveform-cache';

const stored: EditorWaveform = { version: 1, bucketsPerSecond: 100, durationMs: 1000, peaks: Array.from({ length: 100 }, () => 10) };
const chunkSource = (): ClipSource => ({
  frame: async () => null,
  dispose: vi.fn(),
  audio: () => ({
    async *[Symbol.asyncIterator]() {
      yield { buffer: { numberOfChannels: 1, sampleRate: 1000, length: 1000, getChannelData: () => new Float32Array(1000).fill(0.5) } as unknown as AudioBuffer, timestamp: 0, duration: 1 };
    },
  }),
});

function setup(summary: EditorWaveform | null) {
  const client = { query: vi.fn(async () => ({ summary })), command: vi.fn(async () => ({ saved: true })) };
  const open = vi.fn(async () => chunkSource());
  return { client, open, cache: createWaveformCache(client as never, 'p1', open) };
}

describe('waveform cache', () => {
  it('returns a stored summary with no decode', async () => {
    const { client, open, cache } = setup(stored);
    expect(await cache.get('a')).toEqual(stored);
    expect(open).not.toHaveBeenCalled();
    expect(client.command).not.toHaveBeenCalled();
  });
  it('decodes once and saves once for two concurrent callers', async () => {
    const { client, open, cache } = setup(null);
    const [a, b] = await Promise.all([cache.get('a'), cache.get('a')]);
    expect(a).toEqual(b);
    expect(a!.peaks.every((p) => p === 128)).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(client.command).toHaveBeenCalledTimes(1);
    expect(client.command).toHaveBeenCalledWith('editor.saveWaveform', { assetId: 'a', summary: a }, 'project:p1');
    await cache.get('a');
    expect(open).toHaveBeenCalledTimes(1);
  });
  it('still returns the summary when saving fails', async () => {
    const { client, cache } = setup(null);
    client.command.mockRejectedValue(new Error('no'));
    expect((await cache.get('a'))!.durationMs).toBe(1000);
  });
  it('a failed decode resolves null and is not retried', async () => {
    const { open, cache } = setup(null);
    open.mockRejectedValue(new Error('bad'));
    expect(await cache.get('a')).toBeNull();
    expect(await cache.get('a')).toBeNull();
    expect(open).toHaveBeenCalledTimes(1);
  });
});
