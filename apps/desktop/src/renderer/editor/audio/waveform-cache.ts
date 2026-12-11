// Waveform cache (E5-T03b, A-E5-5): per editor session and asset one promise. The stored summary wins; otherwise the whole source
// is decoded once, summarized and saved, so a later open never decodes it again.
import type { EditorWaveform, KineClient } from '@kine/schema';
import type { AudioChunk, ClipSource } from '../playback/decoder';
import { summarize } from './waveform';

export interface WaveformCache {
  get(assetId: string): Promise<EditorWaveform | null>;
}

export function createWaveformCache(client: Pick<KineClient, 'query' | 'command'>, projectId: string, open: (assetId: string) => Promise<ClipSource>): WaveformCache {
  const stream = `project:${projectId}` as const;
  const cache = new Map<string, Promise<EditorWaveform | null>>();

  const compute = async (assetId: string): Promise<EditorWaveform | null> => {
    try {
      const stored = await client.query('editor.waveform', { assetId }, stream).then((r) => r.summary, () => null);
      if (stored !== null) return stored;
      const source = await open(assetId);
      try {
        const chunks: AsyncIterable<AudioChunk> | null = source.audio(0, Number.POSITIVE_INFINITY);
        if (chunks === null) return null;
        const summary = await summarize(chunks, null);
        if (summary !== null) await client.command('editor.saveWaveform', { assetId, summary }, stream).catch(() => undefined);
        return summary;
      } finally {
        source.dispose();
      }
    } catch {
      return null; // a failed decode is not retried in this session
    }
  };

  return {
    get(assetId) {
      let p = cache.get(assetId);
      if (p === undefined) {
        p = compute(assetId);
        cache.set(assetId, p);
      }
      return p;
    },
  };
}
