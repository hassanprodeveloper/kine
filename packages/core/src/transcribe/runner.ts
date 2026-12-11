// Transcription runner (E8-T01c, A-E8-3): one run at a time, assets one by one (decode, then transcribe), session-only.
// It knows nothing of ffmpeg or the worker: both come in through `RunnerDeps`, so tests inject fakes.
import { ulid } from 'ulid';
import { kineError } from '../errors';
import type { Segment, Transcriber } from './transcriber';

export type RunState = 'running' | 'done' | 'failed' | 'cancelled';
export interface ProgressEvent {
  runId: string;
  state: RunState;
  doneAssets: number;
  totalAssets: number;
  pct: number;
}
export interface RunResult {
  state: RunState;
  transcripts: { assetId: string; segments: Segment[] }[];
  error?: string;
}
export interface RunRequest {
  assetIds: string[];
  modelId: string;
  language: string;
}

export interface RunnerDeps {
  /** Throws `invalid_request` with prefix `asset_not_ready:` for an asset that is not a ready audio or video asset. */
  checkAsset(assetId: string): void;
  modelReady(modelId: string): boolean;
  /** 16 kHz mono samples of the asset; null when it has no audio stream. */
  decode(assetId: string, signal: AbortSignal): Promise<Float32Array | null>;
  transcriber(modelId: string): Transcriber;
  emit(e: ProgressEvent): void;
  now(): number;
  /** Progress cadence (07 §4): 500 ms. State changes are always sent. */
  progressIntervalMs?: number;
}

const MAX_KEPT_RUNS = 20;

interface Run {
  id: string;
  state: RunState;
  transcripts: { assetId: string; segments: Segment[] }[];
  error?: string;
  controller: AbortController;
  done: Promise<void>;
}

export function createTranscribeRunner(deps: RunnerDeps) {
  const interval = deps.progressIntervalMs ?? 500;
  const runs = new Map<string, Run>();
  const cache = new Map<string, Segment[]>();
  let active: Run | undefined;

  const find = (runId: string): Run => {
    const r = runs.get(runId);
    if (!r) throw kineError('invalid_request', 'Unknown transcription run');
    return r;
  };

  async function execute(run: Run, req: RunRequest): Promise<void> {
    const total = req.assetIds.length;
    let lastPct = 0;
    let lastSent = Number.NEGATIVE_INFINITY;
    const send = (done: number, cur: number, force: boolean): void => {
      const pct = Math.min(100, Math.max(lastPct, Math.round(((done + cur / 100) / total) * 1000) / 10));
      lastPct = pct;
      const t = deps.now();
      if (!force && t - lastSent < interval) return;
      lastSent = t;
      deps.emit({ runId: run.id, state: run.state, doneAssets: done, totalAssets: total, pct });
    };
    let done = 0;
    try {
      send(0, 0, true);
      for (const assetId of req.assetIds) {
        if (run.controller.signal.aborted) break;
        const key = `${assetId}|${req.modelId}|${req.language}`;
        let segments = cache.get(key);
        if (segments === undefined) {
          const samples = await deps.decode(assetId, run.controller.signal);
          if (run.controller.signal.aborted) break;
          segments =
            samples === null || samples.length === 0
              ? []
              : await deps.transcriber(req.modelId).transcribe(samples, req.language, (p) => send(done, Math.min(100, Math.max(0, p)), false), run.controller.signal);
          if (run.controller.signal.aborted) break;
          cache.set(key, segments);
        }
        run.transcripts.push({ assetId, segments });
        done += 1;
        send(done, 0, false);
      }
      if (run.controller.signal.aborted) run.state = 'cancelled';
      else run.state = 'done';
    } catch (e) {
      if (run.controller.signal.aborted) run.state = 'cancelled';
      else {
        run.state = 'failed';
        run.error = e instanceof Error && e.message !== '' ? e.message : 'Transcription failed';
      }
    }
    if (run.state !== 'done') run.transcripts.length = run.state === 'cancelled' ? 0 : run.transcripts.length;
    lastPct = run.state === 'done' ? 100 : lastPct;
    deps.emit({ runId: run.id, state: run.state, doneAssets: done, totalAssets: total, pct: run.state === 'done' ? 100 : lastPct });
    active = undefined;
  }

  return {
    start(req: RunRequest): { runId: string } {
      for (const id of req.assetIds) deps.checkAsset(id);
      if (!deps.modelReady(req.modelId)) throw kineError('invalid_request', `model_not_ready: ${req.modelId}`);
      if (active) throw kineError('invalid_request', 'busy: a transcription is already running');
      const run: Run = { id: ulid(deps.now()), state: 'running', transcripts: [], controller: new AbortController(), done: Promise.resolve() };
      active = run;
      runs.set(run.id, run);
      while (runs.size > MAX_KEPT_RUNS) runs.delete(runs.keys().next().value as string);
      run.done = execute(run, req);
      return { runId: run.id };
    },
    cancel(runId: string): { cancelled: boolean } {
      const run = runs.get(runId);
      if (!run || run.state !== 'running' || run.controller.signal.aborted) return { cancelled: false };
      run.controller.abort();
      return { cancelled: true };
    },
    result(runId: string): RunResult {
      const r = find(runId);
      return { state: r.state, transcripts: r.transcripts.map((t) => ({ ...t })), ...(r.error !== undefined ? { error: r.error } : {}) };
    },
    isActive(): boolean {
      return active !== undefined;
    },
    /** Resolves when the running run (if any) has finished; for tests and engine stop. */
    async idle(): Promise<void> {
      while (active) await active.done;
    },
    /** Engine stop: cancel a running run and wait for it. */
    async stop(): Promise<void> {
      active?.controller.abort();
      await this.idle();
    },
  };
}

export type TranscribeRunner = ReturnType<typeof createTranscribeRunner>;
