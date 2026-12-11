// Worker adapter (E8-T01c): lifecycle with a fake worker: start on first run, 60 s idle end, crash, cancel.
import { describe, expect, it } from 'vitest';
import { createWorkerTranscriber, WORKER_CRASH_MESSAGE, type WorkerLike } from './transcriber';
import type { WorkerIn, WorkerOut } from './worker';
import { estimateChunks, mapChunks } from './worker';

interface Fake extends WorkerLike {
  handlers: Record<string, (x: never) => void>;
  terminated: boolean;
  posted: WorkerIn[];
}
function rig(reply: (m: WorkerIn, send: (o: WorkerOut) => void, w: Fake) => void) {
  const made: Fake[] = [];
  class FakeImpl implements Fake {
    handlers: Record<string, (x: never) => void> = {};
    terminated = false;
    posted: WorkerIn[] = [];
    on(ev: string, cb: (x: never) => void) { this.handlers[ev] = cb; return this; }
    postMessage(m: WorkerIn) { this.posted.push(m); queueMicrotask(() => reply(m, (o) => this.handlers['message']?.(o as never), this)); }
    terminate() { this.terminated = true; }
  }
  const timers: { cb: () => void; ms: number }[] = [];
  const t = createWorkerTranscriber({
    modelDir: '/m', workerPath: '/w.js', idleMs: 60_000,
    create: () => { const f = new FakeImpl(); made.push(f); return f; },
    setTimer: (cb, ms) => { timers.push({ cb, ms }); return {}; },
    clearTimer: () => { timers.length = 0; },
  });
  return { t, made, timers };
}
const ok = (m: WorkerIn, send: (o: WorkerOut) => void) => {
  if (m.type === 'init') send({ type: 'ready' });
  else { send({ type: 'progress', id: m.id, pct: 40 }); send({ type: 'result', id: m.id, segments: [{ text: 'hi', startMs: 1, endMs: 2 }] }); }
};
const run = (t: ReturnType<typeof rig>['t'], signal = new AbortController().signal, p: (n: number) => void = () => {}) => t.transcribe(new Float32Array(4), 'en', p, signal);

describe('worker transcriber', () => {
  it('starts one worker on the first run, reuses it, and ends it after 60 s idle', async () => {
    const { t, made, timers } = rig(ok);
    const seen: number[] = [];
    expect(await run(t, undefined, (n) => seen.push(n))).toEqual([{ text: 'hi', startMs: 1, endMs: 2 }]);
    await run(t);
    expect(made).toHaveLength(1);
    expect(made[0]!.posted[0]).toEqual({ type: 'init', modelDir: '/m' });
    expect(seen).toEqual([40]);
    expect(timers.at(-1)!.ms).toBe(60_000);
    timers.at(-1)!.cb();
    expect(made[0]!.terminated).toBe(true);
    await run(t);
    expect(made).toHaveLength(2);
  });
  it('a crash rejects with the fixed message and the next run starts a new worker', async () => {
    let first = true;
    const { t, made } = rig((m, send, w) => {
      if (m.type === 'init') send({ type: 'ready' });
      else if (first) { first = false; w.handlers['exit']?.(1 as never); }
      else ok(m, send);
    });
    await expect(run(t)).rejects.toThrow(WORKER_CRASH_MESSAGE);
    await run(t);
    expect(made).toHaveLength(2);
  });
  it('cancel ends the worker and rejects', async () => {
    const ac = new AbortController();
    const { t, made } = rig((m, send) => { if (m.type === 'init') send({ type: 'ready' }); });
    const p = run(t, ac.signal);
    await new Promise((r) => setTimeout(r, 5));
    ac.abort();
    await expect(p).rejects.toThrow('aborted');
    expect(made[0]!.terminated).toBe(true);
  });
  it('an init error rejects with the message', async () => {
    const { t } = rig((m, send) => { if (m.type === 'init') send({ type: 'error', id: -1, message: 'Model could not be loaded' }); });
    await expect(run(t)).rejects.toThrow('Model could not be loaded');
  });
});

describe('worker helpers', () => {
  it('maps chunks like upstream', () => {
    expect(mapChunks([{ text: ' a', timestamp: [0.5, 1.25] }, { text: 'b', timestamp: [2, null] }, { text: 'c' }])).toEqual([
      { text: ' a', startMs: 500, endMs: 1250 },
      { text: 'b', startMs: 2000, endMs: 2000 },
    ]);
    expect(mapChunks(undefined)).toEqual([]);
  });
  it('estimates windows from a 20 s step', () => {
    expect(estimateChunks(0)).toBe(1);
    expect(estimateChunks(16_000 * 41)).toBe(3);
  });
});
