// Contract test for the pitch-keeping stretch (E5-T04c, A-E5-7): turns the library facts the research left UNVERIFIED into checked ones.
import { describe, expect, it } from 'vitest';
import { stretchPcm } from './stretch';

const SR = 48_000;
const sine = (hz: number, seconds: number): Float32Array => Float32Array.from({ length: Math.round(seconds * SR) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR));

/** Dominant frequency from upward zero crossings over the middle of the signal (edges of a stretch carry the window ramp). */
const freqOf = (x: Float32Array): number => {
  const from = Math.floor(x.length * 0.2);
  const to = Math.floor(x.length * 0.8);
  const crossings: number[] = [];
  for (let i = from + 1; i < to; i++) {
    const a = x[i - 1]!;
    const b = x[i]!;
    if (a < 0 && b >= 0) crossings.push(i - 1 + -a / (b - a));
  }
  return ((crossings.length - 1) * SR) / (crossings[crossings.length - 1]! - crossings[0]!);
};

/** What `playbackRate` does (Keep pitch off): read the source faster, pitch follows. */
const resample = (x: Float32Array, rate: number): Float32Array =>
  Float32Array.from({ length: Math.round(x.length / rate) }, (_, i) => {
    const p = i * rate;
    const k = Math.floor(p);
    return x[k]! + ((x[k + 1] ?? x[k]!) - x[k]!) * (p - k);
  });

describe('stretchPcm (Keep pitch on)', () => {
  for (const rate of [1.5, 0.75]) {
    it(`rate ${rate}: duration is round(len / rate) within 1 % and the pitch stays 440 Hz within 2 %`, () => {
      const input = sine(440, 2);
      const [l, r] = stretchPcm([input, input], SR, rate);
      const expected = Math.round(input.length / rate);
      expect(Math.abs(l.length - expected) / expected).toBeLessThan(0.01);
      expect(r.length).toBe(l.length);
      const f = freqOf(l);
      console.log(`keep pitch, rate ${rate}: ${l.length} samples (expected ${expected}), ${f.toFixed(2)} Hz`);
      expect(Math.abs(f - 440) / 440).toBeLessThan(0.02);
    });
  }
  it('rate 1 returns the input', () => {
    const input = sine(440, 0.5);
    expect(stretchPcm([input, input], SR, 1)[0]).toBe(input);
  });
  it('Keep pitch off (playbackRate): the frequency scales with the rate', () => {
    for (const rate of [1.5, 0.75]) {
      const f = freqOf(resample(sine(440, 2), rate));
      console.log(`pitch follows, rate ${rate}: ${f.toFixed(2)} Hz`);
      expect(Math.abs(f - 440 * rate) / (440 * rate)).toBeLessThan(0.02);
    }
  });
});
