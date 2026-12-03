import { describe, expect, it } from 'vitest';
import { evaluateSoak, runSampler, type SoakSample } from './soak-sampler';

const MB = 1024 * 1024;
const series = (n: number, f: (i: number) => Partial<SoakSample>): SoakSample[] =>
  Array.from({ length: n }, (_, i) => ({ tMs: i * 300_000, rendererRssBytes: 400 * MB, engineRssBytes: 200 * MB, engineTimers: 5, engineListeners: 8, ...f(i) }));

describe('evaluateSoak', () => {
  it('passes a flat series', () => {
    expect(evaluateSoak(series(12, () => ({}))).ok).toBe(true);
  });
  it('passes noisy non-monotonic counts', () => {
    expect(evaluateSoak(series(12, (i) => ({ engineTimers: 5 + (i % 3) }))).ok).toBe(true);
  });
  it('fails monotonic timers', () => {
    const v = evaluateSoak(series(12, (i) => ({ engineTimers: 5 + i })));
    expect(v.ok).toBe(false);
    expect(v.failures.join()).toContain('engineTimers');
  });
  it('fails monotonic listeners', () => {
    expect(evaluateSoak(series(12, (i) => ({ engineListeners: 8 + i }))).failures.join()).toContain('engineListeners');
  });
  it('fails engine RSS growth >= 50 MB', () => {
    const v = evaluateSoak(series(12, (i) => ({ engineRssBytes: 200 * MB + (i === 11 ? 50 * MB : 0) })));
    expect(v.failures.join()).toContain('engine RSS growth');
  });
  it('passes engine RSS growth just under 50 MB', () => {
    expect(evaluateSoak(series(12, (i) => ({ engineRssBytes: 200 * MB + (i === 11 ? 49 * MB : 0) }))).ok).toBe(true);
  });
  it('fails renderer >= 1.5 GB', () => {
    const v = evaluateSoak(series(12, (i) => ({ rendererRssBytes: i === 5 ? 1.5 * 1024 * MB : 400 * MB })));
    expect(v.failures.join()).toContain('renderer memory');
  });
  it('fails with no samples', () => {
    expect(evaluateSoak([]).ok).toBe(false);
  });
});

describe('runSampler', () => {
  it('samples at start, every interval and at the end', async () => {
    const slept: number[] = [];
    const out = await runSampler(async (tMs) => ({ tMs, rendererRssBytes: 1, engineRssBytes: 1 }), 25, 10, async (ms) => void slept.push(ms));
    expect(out.map((s) => s.tMs)).toEqual([0, 10, 20, 25]);
    expect(slept).toEqual([10, 10, 5]);
  });
});
