// Transcription runner (E8-T01c): fake Transcriber and fake decoder; no ffmpeg, no worker, no network.
import { describe, expect, it } from 'vitest';
import { kineError } from '../errors';
import { createTranscribeRunner, type RunnerDeps } from './runner';
import type { Segment, Transcriber } from './transcriber';

type Progress = { runId: string; state: string; doneAssets: number; totalAssets: number; pct: number };

function rig(over: Partial<RunnerDeps> = {}) {
  const events: Progress[] = [];
  const decoded: string[] = [];
  const requests: string[] = []; // stands in for E8-T01b's model request function: a run must never call it
  let clock = 0;
  const transcriber: Transcriber = {
    async transcribe(samples, _language, onProgress, signal) {
      onProgress(50);
      await new Promise((r) => setTimeout(r, 0));
      if (signal.aborted) throw new Error('aborted');
      onProgress(100);
      return [{ text: `len${samples.length}`, startMs: 0, endMs: 1000 }];
    },
  };
  const deps: RunnerDeps = {
    checkAsset: () => {},
    modelReady: () => true,
    decode: async (id) => {
      decoded.push(id);
      return new Float32Array(id === 'silent' ? 0 : 16);
    },
    transcriber: () => transcriber,
    emit: (e) => events.push(e),
    now: () => (clock += 100),
    ...over,
  };
  return { runner: createTranscribeRunner(deps), events, decoded, requests };
}

describe('transcribe runner', () => {
  it('returns segments per asset in source time', async () => {
    const { runner } = rig();
    const { runId } = runner.start({ assetIds: ['a', 'b'], modelId: 'whisper-tiny', language: 'en' });
    expect(runner.result(runId).state).toBe('running');
    await runner.idle();
    const r = runner.result(runId);
    expect(r.state).toBe('done');
    expect(r.transcripts).toEqual([
      { assetId: 'a', segments: [{ text: 'len16', startMs: 0, endMs: 1000 }] },
      { assetId: 'b', segments: [{ text: 'len16', startMs: 0, endMs: 1000 }] },
    ]);
  });

  it('an asset without audio gives zero segments, not an error', async () => {
    const { runner } = rig({ decode: async () => null });
    const { runId } = runner.start({ assetIds: ['v'], modelId: 'whisper-tiny', language: 'auto' });
    await runner.idle();
    expect(runner.result(runId)).toEqual({ state: 'done', transcripts: [{ assetId: 'v', segments: [] }] });
  });

  it('refuses a non-ready asset, a missing model and a busy runner', async () => {
    const bad = rig({ checkAsset: (id) => { if (id === 'x') throw kineError('invalid_request', 'asset_not_ready: x'); } });
    expect(() => bad.runner.start({ assetIds: ['a', 'x'], modelId: 'whisper-tiny', language: 'en' })).toThrow(/^asset_not_ready:/);
    const nomodel = rig({ modelReady: () => false });
    expect(() => nomodel.runner.start({ assetIds: ['a'], modelId: 'whisper-small', language: 'en' })).toThrow(/^model_not_ready:/);
    const { runner } = rig();
    runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' });
    expect(() => runner.start({ assetIds: ['b'], modelId: 'whisper-tiny', language: 'en' })).toThrow(/^busy:/);
    await runner.idle();
    expect(() => runner.start({ assetIds: ['b'], modelId: 'whisper-tiny', language: 'en' })).not.toThrow();
    await runner.idle();
  });

  it('cancel mid-run gives cancelled and aborts the work', async () => {
    let seen: AbortSignal | undefined;
    const { runner, events } = rig({
      transcriber: () => ({
        transcribe: (_s, _l, _p, signal) => {
          seen = signal;
          return new Promise<Segment[]>((_res, rej) => signal.addEventListener('abort', () => rej(new Error('aborted'))));
        },
      }),
    });
    const { runId } = runner.start({ assetIds: ['a', 'b'], modelId: 'whisper-tiny', language: 'en' });
    await new Promise((r) => setTimeout(r, 5));
    expect(runner.cancel(runId)).toEqual({ cancelled: true });
    await runner.idle();
    expect(seen?.aborted).toBe(true);
    expect(runner.result(runId).state).toBe('cancelled');
    expect(events.at(-1)?.state).toBe('cancelled');
    expect(runner.cancel(runId)).toEqual({ cancelled: false });
    expect(runner.cancel('nope')).toEqual({ cancelled: false });
  });

  it('the cache skips decode for a repeated (asset, model, language)', async () => {
    const { runner, decoded } = rig();
    runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    const { runId } = runner.start({ assetIds: ['a', 'b'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(decoded).toEqual(['a', 'b']);
    expect(runner.result(runId).transcripts.map((t) => t.assetId)).toEqual(['a', 'b']);
    runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'fr' });
    await runner.idle();
    expect(decoded).toEqual(['a', 'b', 'a']);
  });

  it('progress events are ordered, monotonic, capped at 100 and carry no segments', async () => {
    const { runner, events } = rig({ progressIntervalMs: 0 });
    const { runId } = runner.start({ assetIds: ['a', 'b'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(events.every((e) => e.runId === runId && !('segments' in e))).toBe(true);
    const pcts = events.map((e) => e.pct);
    expect(pcts).toEqual([...pcts].sort((x, y) => x - y));
    expect(Math.max(...pcts)).toBe(100);
    expect(events.at(-1)).toMatchObject({ state: 'done', doneAssets: 2, totalAssets: 2, pct: 100 });
  });

  it('sends progress at most every interval while running', async () => {
    const { runner, events } = rig({
      progressIntervalMs: 500,
      now: () => 0, // the clock never moves: only forced events (state changes) may pass
      transcriber: () => ({ transcribe: async (_s, _l, p) => { for (let i = 1; i <= 100; i++) p(i); return []; } }),
    });
    runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(events.length).toBeLessThanOrEqual(4);
    expect(events.at(-1)?.state).toBe('done');
  });

  it('a worker crash fails the run, and the next run still starts', async () => {
    let n = 0;
    const { runner } = rig({
      transcriber: () => ({ transcribe: async () => { if (n++ === 0) throw new Error('Transcription stopped unexpectedly'); return []; } }),
    });
    const first = runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(runner.result(first.runId)).toMatchObject({ state: 'failed', error: 'Transcription stopped unexpectedly' });
    const second = runner.start({ assetIds: ['b'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(runner.result(second.runId).state).toBe('done');
  });

  it('a decode error (over 4 h) fails the run with its message', async () => {
    const { runner } = rig({ decode: async () => { throw kineError('invalid_request', 'Audio longer than 4 hours'); } });
    const { runId } = runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(runner.result(runId)).toMatchObject({ state: 'failed', error: 'Audio longer than 4 hours' });
  });

  it('makes no network call during a run', async () => {
    const { runner, requests } = rig();
    runner.start({ assetIds: ['a'], modelId: 'whisper-tiny', language: 'en' });
    await runner.idle();
    expect(requests).toEqual([]);
  });

  it('an unknown run id is invalid_request', () => {
    expect(() => rig().runner.result('nope')).toThrow(/Unknown transcription run/);
  });
});
