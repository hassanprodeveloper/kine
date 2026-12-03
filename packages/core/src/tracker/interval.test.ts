// Adaptive poll interval (07 §3) on a fake clock: schedule across expected-finish phases; stops at expiry.
import { describe, expect, it } from 'vitest';
import type { ModelManifest } from '@kine/schema';
import { durationBucket, expectedSec, jitter, latencyKey, nextPollDelayMs, seedLatencySec, updateEwma } from './interval';

const manifest = { id: 'seedance-2.5', latency: { baseSec: 60, perOutputSec: 8, byResolution: { '480p': 0.5, '720p': 1, '1080p': 1.8, '4k': 3.5 } } } as unknown as ModelManifest;
const EXPECTED = 100_000;
const at = (elapsedMs: number, queued = false) => nextPollDelayMs({ elapsedMs, expectedMs: EXPECTED, queued });

describe('nextPollDelayMs', () => {
  it('queued polls every 20 s whatever the elapsed time', () => {
    expect(at(0, true)).toBe(20_000);
    expect(at(500_000, true)).toBe(20_000);
  });
  it('<50 % of expected: 30 s', () => {
    expect(at(0)).toBe(30_000);
    expect(at(49_999)).toBe(30_000);
  });
  it('50-90 %: 10 s (inclusive of both ends)', () => {
    expect(at(50_000)).toBe(10_000);
    expect(at(90_000)).toBe(10_000);
  });
  it('>90 %: 4 s up to 150 %', () => {
    expect(at(90_001)).toBe(4_000);
    expect(at(150_000)).toBe(4_000);
  });
  it('>150 % (overdue): 15 s', () => {
    expect(at(150_001)).toBe(15_000);
  });
});

describe('jitter', () => {
  it('is +-10 %', () => {
    expect(jitter(10_000, () => 0)).toBe(9_000);
    expect(jitter(10_000, () => 0.5)).toBe(10_000);
    expect(jitter(10_000, () => 1)).toBe(11_000);
  });
});

describe('expected generation time', () => {
  it('buckets durations <=5 / <=10 / <=15 / >15 s', () => {
    expect([1, 5, 5.1, 10, 12, 15, 15.1].map(durationBucket)).toEqual(['le5', 'le5', 'le10', 'le10', 'le15', 'le15', 'gt15']);
  });
  it('seed = (baseSec + perOutputSec x duration) x resolution factor', () => {
    expect(seedLatencySec(manifest, '720p', 5)).toBe(100);
    expect(seedLatencySec(manifest, '4k', 5)).toBe(350);
    expect(seedLatencySec(manifest, 'unknown', 5)).toBe(100); // missing factor -> 1
  });
  it('EWMA (alpha 0.3) replaces the seed once observed', () => {
    const key = latencyKey('seedance-2.5', '720p', 'le5');
    expect(key).toBe('seedance-2.5|720p|le5');
    expect(expectedSec(manifest, {}, '720p', 5)).toBe(100);
    expect(expectedSec(manifest, { [key]: 40 }, '720p', 5)).toBe(40);
    expect(updateEwma(100, 40)).toBeCloseTo(0.3 * 40 + 0.7 * 100);
  });
});
