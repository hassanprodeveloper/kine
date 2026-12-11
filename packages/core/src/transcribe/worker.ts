/*
 * Ported from opencut-classic `apps/web/src/services/transcription/worker.ts` (MIT, pinned cf5e79e9), rewritten for a Node
 * `worker_threads` Worker: no web worker globals, the model comes from a local directory only, no remote loading.
 * MIT License. Copyright (c) the OpenCut authors. See THIRD_PARTY.
 */
import { parentPort } from 'node:worker_threads';

// E8-T01c (1): chunking constants from upstream `transcription/audio.ts`.
const CHUNK_LENGTH_S = 30;
const STRIDE_LENGTH_S = 5;
const SAMPLE_RATE = 16_000;

export type WorkerIn =
  | { type: 'init'; modelDir: string }
  | { type: 'transcribe'; id: number; samples: Float32Array; language: string };
export type WorkerOut =
  | { type: 'ready' }
  | { type: 'progress'; id: number; pct: number }
  | { type: 'result'; id: number; segments: { text: string; startMs: number; endMs: number }[] }
  | { type: 'error'; id: number; message: string };

interface AsrChunk {
  text?: string;
  timestamp?: [number | null, number | null];
}
type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ chunks?: AsrChunk[] }>;

const port = parentPort;
let asr: Asr | undefined;

/** Upstream mapping: `start: timestamp[0] ?? 0`, `end: timestamp[1] ?? timestamp[0] ?? 0`; seconds become integer ms. */
export function mapChunks(chunks: AsrChunk[] | undefined): { text: string; startMs: number; endMs: number }[] {
  const out: { text: string; startMs: number; endMs: number }[] = [];
  for (const c of chunks ?? []) {
    if (!c.timestamp || c.timestamp.length < 2) continue;
    const start = c.timestamp[0] ?? 0;
    const end = c.timestamp[1] ?? c.timestamp[0] ?? 0;
    out.push({ text: c.text ?? '', startMs: Math.round(start * 1000), endMs: Math.round(end * 1000) });
  }
  return out;
}

/** Windows the pipeline will process: the step between windows is chunk length minus two strides. */
export function estimateChunks(sampleCount: number): number {
  const step = (CHUNK_LENGTH_S - 2 * STRIDE_LENGTH_S) * SAMPLE_RATE;
  return Math.max(1, Math.ceil(sampleCount / step));
}

async function init(modelDir: string): Promise<void> {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowRemoteModels = false; // no network: the runtime only reads the directory E8-T01b filled
  env.allowLocalModels = true;
  asr = (await pipeline('automatic-speech-recognition', modelDir, { dtype: 'q4', device: 'cpu', local_files_only: true })) as unknown as Asr;
}

if (port) {
  const send = (m: WorkerOut): void => port.postMessage(m);
  port.on('message', (m: WorkerIn) => {
    void (async () => {
      if (m.type === 'init') {
        try {
          await init(m.modelDir);
          send({ type: 'ready' });
        } catch (e) {
          send({ type: 'error', id: -1, message: e instanceof Error ? e.message : 'Model could not be loaded' });
        }
        return;
      }
      try {
        if (!asr) throw new Error('Model is not loaded');
        const total = estimateChunks(m.samples.length);
        let done = 0;
        const res = await asr(m.samples, {
          chunk_length_s: CHUNK_LENGTH_S,
          stride_length_s: STRIDE_LENGTH_S,
          language: m.language === 'auto' ? undefined : m.language,
          return_timestamps: true,
          chunk_callback: () => send({ type: 'progress', id: m.id, pct: Math.min(99, Math.round((++done / total) * 100)) }),
        });
        send({ type: 'result', id: m.id, segments: mapChunks(res.chunks) });
      } catch (e) {
        send({ type: 'error', id: m.id, message: e instanceof Error ? e.message : 'Transcription failed' });
      }
    })();
  });
}
