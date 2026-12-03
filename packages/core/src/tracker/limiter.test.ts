// Limiter (07 §5): slots per provider x model held until terminal, 4K own pool, RPM token bucket for creates.
import { describe, expect, it } from 'vitest';
import type { ModelManifest } from '@kine/schema';
import { createLimiter, createTokenBucket, manifestLimits, settingsLimits, type LimitSpec } from './limiter';

const manifest = (over: Partial<ModelManifest['limits']> = {}) =>
  ({ id: 'seedance-2.5', provider: 'byteplus', limits: { rpm: 180, concurrencyDefault: 3, concurrencyMax: 10, dependsOnAccount: true, byResolution: { '4k': { rpm: 15, concurrency: 1 } }, ...over } }) as unknown as ModelManifest;

describe('manifestLimits (Q-1-20, Q-1-5)', () => {
  it('uses concurrencyDefault and rpm from the manifest', () => {
    expect(manifestLimits(manifest(), '720p')).toMatchObject({ slotKey: 'byteplus|seedance-2.5', slots: 3, rpm: 180 });
  });
  it('4K is its own pool: 1 slot, 15 RPM', () => {
    expect(manifestLimits(manifest(), '4k')).toMatchObject({ slotKey: 'byteplus|seedance-2.5|4k', slots: 1, rpm: 15 });
  });
});

describe('Limiter slots', () => {
  for (const slots of [3, 10]) {
    it(`honours ${slots} slots: ${slots} acquire, the next waits, release frees one`, () => {
      const lim = createLimiter({ now: () => 0 });
      const spec: LimitSpec = { slotKey: 'p|m', slots, rpmKey: 'p|m', rpm: null };
      for (let i = 0; i < slots; i++) expect(lim.tryAcquire(spec)).toEqual({ ok: true });
      expect(lim.tryAcquire(spec)).toEqual({ ok: false, reason: 'slots' });
      expect(lim.inUse('p|m')).toBe(slots);
      lim.release('p|m');
      expect(lim.tryAcquire(spec)).toEqual({ ok: true });
    });
  }
  it('pools are independent (4K does not use the 720p slots)', () => {
    const lim = createLimiter({ now: () => 0 });
    const m = manifest();
    for (let i = 0; i < 3; i++) lim.tryAcquire(manifestLimits(m, '720p'));
    expect(lim.tryAcquire(manifestLimits(m, '720p')).ok).toBe(false);
    expect(lim.tryAcquire(manifestLimits(m, '4k')).ok).toBe(true);
    expect(lim.tryAcquire(manifestLimits(m, '4k')).ok).toBe(false);
  });
  it('hold counts a resumed job against the slots', () => {
    const lim = createLimiter({ now: () => 0 });
    const spec: LimitSpec = { slotKey: 'p|m', slots: 1, rpmKey: 'p|m', rpm: null };
    lim.hold('p|m');
    expect(lim.tryAcquire(spec)).toEqual({ ok: false, reason: 'slots' });
  });
  it('release never goes below zero', () => {
    const lim = createLimiter({ now: () => 0 });
    lim.release('x');
    expect(lim.inUse('x')).toBe(0);
  });
});

describe('RPM token bucket', () => {
  it('180 RPM allows a burst of 180 then 3 per second', () => {
    let t = 0;
    const b = createTokenBucket({ ratePerSec: 3, capacity: 180, now: () => t });
    for (let i = 0; i < 180; i++) expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
    expect(b.msUntil()).toBe(334); // ceil(1000 / 3)
    t += 334;
    expect(b.tryTake()).toBe(true);
    expect(b.tryTake()).toBe(false);
  });
  it('a refused RPM acquire does not leak a slot and reports when to retry', () => {
    let t = 0;
    const lim = createLimiter({ now: () => t });
    const spec: LimitSpec = { slotKey: 'p|m', slots: 5, rpmKey: 'p|m', rpm: 60 };
    for (let i = 0; i < 5; i++) {
      expect(lim.tryAcquire(spec)).toEqual({ ok: true });
      lim.release('p|m');
    }
    expect(lim.tryAcquire(spec)).toEqual({ ok: false, reason: 'rpm', retryInMs: 1000 });
    expect(lim.inUse('p|m')).toBe(0);
    t += 1000;
    expect(lim.tryAcquire(spec)).toEqual({ ok: true });
  });
  it('the burst is capped at the slot count: an idle minute does not bank 180 creates', () => {
    let t = 0;
    const lim = createLimiter({ now: () => t });
    const spec: LimitSpec = { slotKey: 'p|m', slots: 3, rpmKey: 'p|m', rpm: 180 };
    t += 600_000; // long idle
    for (let i = 0; i < 3; i++) {
      expect(lim.tryAcquire(spec)).toEqual({ ok: true });
      lim.release('p|m');
    }
    expect(lim.tryAcquire(spec)).toEqual({ ok: false, reason: 'rpm', retryInMs: 334 });
  });

});

describe('settingsLimits (V14-T09, PL-22)', () => {
  const m = (id: string) => ({ ...manifest(), id, family: 'seedance' }) as unknown as ModelManifest;
  it('with no stored row it equals the manifest limits (concurrencyDefault)', () => {
    expect(settingsLimits(() => undefined)(m('a'), '720p')).toEqual(manifestLimits(m('a'), '720p'));
  });
  it('runs at most the stored number of jobs per family, across models, on a fake clock', () => {
    let t = 0;
    const lim = createLimiter({ now: () => t });
    const limits = settingsLimits((p, f) => (p === 'byteplus' && f === 'seedance' ? 2 : null));
    expect(lim.tryAcquire(limits(m('a'), '720p')).ok).toBe(true);
    expect(lim.tryAcquire(limits(m('b'), '720p')).ok).toBe(true);
    expect(lim.tryAcquire(limits(m('a'), '720p'))).toMatchObject({ ok: false });
    t += 60_000;
    expect(lim.tryAcquire(limits(m('a'), '720p'))).toMatchObject({ ok: false, reason: 'slots' });
    lim.release(limits(m('a'), '720p').slotKey);
    expect(lim.tryAcquire(limits(m('b'), '720p')).ok).toBe(true);
  });
  it('leaves the 4K pool on its own limits', () => {
    expect(settingsLimits(() => 9)(m('a'), '4k')).toEqual(manifestLimits(m('a'), '4k'));
  });
});
