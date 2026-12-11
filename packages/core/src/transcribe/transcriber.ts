// The runtime behind the runner (E8-T01c (1)). `Transcriber` is the seam: tests inject a fake and a ruling can swap the runtime.
import { Worker } from 'node:worker_threads';
import type { WorkerIn, WorkerOut } from './worker';

export interface Segment {
  text: string;
  startMs: number;
  endMs: number;
}

export interface Transcriber {
  /** `samples`: 16 kHz mono. `onProgress` gets 0..100 for this asset. Rejects when `signal` aborts. */
  transcribe(samples: Float32Array, language: string, onProgress: (pct: number) => void, signal: AbortSignal): Promise<Segment[]>;
}

export const WORKER_IDLE_MS = 60_000;
export const WORKER_CRASH_MESSAGE = 'Transcription stopped unexpectedly';

/** The slice of `Worker` the adapter uses; tests pass a fake. */
export interface WorkerLike {
  postMessage(m: WorkerIn, transfer?: ArrayBuffer[]): void;
  on(event: 'message', cb: (m: WorkerOut) => void): unknown;
  on(event: 'error', cb: (e: Error) => void): unknown;
  on(event: 'exit', cb: (code: number) => void): unknown;
  terminate(): Promise<unknown> | unknown;
  unref?(): unknown;
}

export interface WorkerTranscriberOptions {
  modelDir: string;
  /** Absolute path of the bundled worker entry (apps/desktop emits it beside the engine). */
  workerPath: string;
  idleMs?: number;
  create?: (path: string) => WorkerLike;
  setTimer?: (cb: () => void, ms: number) => { unref?(): unknown } & object;
  clearTimer?: (t: object) => void;
}

/**
 * Starts the Worker on the first run, ends it after `idleMs` without a request, and ends it on cancel (an inference cannot
 * be interrupted, so cancel drops the worker; the next run starts a new one).
 */
export function createWorkerTranscriber(opts: WorkerTranscriberOptions): Transcriber & { stop(): void } {
  const create = opts.create ?? ((p: string) => new Worker(p) as unknown as WorkerLike);
  const setT = opts.setTimer ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const clearT = opts.clearTimer ?? ((t: object) => clearTimeout(t as NodeJS.Timeout));
  const idleMs = opts.idleMs ?? WORKER_IDLE_MS;

  let worker: WorkerLike | undefined;
  let ready: Promise<void> | undefined;
  let idle: ({ unref?(): unknown } & object) | undefined;
  let nextId = 1;
  let current: { id: number; onMessage(m: WorkerOut): void; fail(e: Error): void } | undefined;
  let initFail: ((e: Error) => void) | undefined;

  const drop = (): void => {
    const w = worker;
    worker = undefined;
    ready = undefined;
    if (w) void Promise.resolve(w.terminate()).catch(() => undefined);
  };
  const startIdle = (): void => {
    if (idle) clearT(idle);
    idle = setT(() => { idle = undefined; if (current === undefined) drop(); }, idleMs);
    idle.unref?.();
  };

  function ensure(): Promise<WorkerLike> {
    if (worker && ready) return ready.then(() => worker as WorkerLike);
    const w = create(opts.workerPath);
    worker = w;
    ready = new Promise<void>((resolve, reject) => {
      initFail = reject;
      w.on('message', (m) => {
        if (m.type === 'ready') resolve();
        else if (m.type === 'error' && m.id === -1) { reject(new Error(m.message)); drop(); }
        else current?.onMessage(m);
      });
      const crash = (): void => {
        if (worker !== w) return; // an ended or replaced worker is not a crash
        const err = new Error(WORKER_CRASH_MESSAGE);
        worker = undefined;
        ready = undefined;
        initFail?.(err);
        current?.fail(err);
      };
      w.on('error', crash);
      w.on('exit', crash);
    });
    ready.catch(() => undefined);
    w.postMessage({ type: 'init', modelDir: opts.modelDir });
    return ready.then(() => w);
  }

  return {
    async transcribe(samples, language, onProgress, signal) {
      if (signal.aborted) throw new Error('aborted');
      if (idle) { clearT(idle); idle = undefined; }
      const w = await ensure();
      if (signal.aborted) { drop(); throw new Error('aborted'); }
      const id = nextId++;
      try {
        return await new Promise<Segment[]>((resolve, reject) => {
          current = {
            id,
            onMessage(m) {
              if (!('id' in m) || m.id !== id) return;
              if (m.type === 'progress') onProgress(m.pct);
              else if (m.type === 'result') resolve(m.segments);
              else if (m.type === 'error') reject(new Error(m.message));
            },
            fail: reject,
          };
          signal.addEventListener('abort', () => { drop(); reject(new Error('aborted')); }, { once: true });
          w.postMessage({ type: 'transcribe', id, samples, language }, [samples.buffer as ArrayBuffer]);
        });
      } finally {
        current = undefined;
        if (worker) startIdle();
      }
    },
    stop: drop,
  };
}
