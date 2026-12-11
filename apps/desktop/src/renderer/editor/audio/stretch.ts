// Pitch-keeping time stretch (E5-T04c, A-E5-7): `@soundtouchjs/core` 2.1.1 (MPL-2.0, unmodified) WSOLA `Stretch` stage, run offline over a whole buffer.
// Preview and export both call it; Keep pitch off never does (playbackRate, E5-T04a).
import { Stretch } from '@soundtouchjs/core';

const BLOCK = 4096;

/**
 * Play `[left, right]` at `rate` (1.5 = 1.5x faster) without changing the pitch. The output is `round(length / rate)` frames long.
 * Rate 1 returns the input arrays.
 */
export function stretchPcm(channels: [Float32Array, Float32Array], sampleRate: number, rate: number): [Float32Array, Float32Array] {
  const [left, right] = channels;
  if (rate === 1 || left.length === 0) return channels;
  const target = Math.max(1, Math.round(left.length / rate));
  const stretch = new Stretch({ createBuffers: true, sampleRate });
  stretch.tempo = rate;
  const input = stretch.inputBuffer!;
  const output = stretch.outputBuffer!;
  const outL = new Float32Array(target);
  const outR = new Float32Array(target);
  let written = 0;
  const drain = (): void => {
    stretch.process();
    const n = Math.min(output.frameCount, target - written);
    if (n > 0) {
      const tmp = new Float32Array(n * 2);
      output.extract(tmp, 0, n);
      for (let i = 0; i < n; i++) {
        outL[written + i] = tmp[2 * i]!;
        outR[written + i] = tmp[2 * i + 1]!;
      }
      written += n;
    }
    output.receive(output.frameCount); // extract does not consume
  };
  // The tail needs input past the end for the last windows; silence pads it.
  const total = left.length + stretch.sampleReq * 2;
  for (let at = 0; at < total && written < target; at += BLOCK) {
    const n = Math.min(BLOCK, total - at);
    const block = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      block[2 * i] = left[at + i] ?? 0;
      block[2 * i + 1] = right[at + i] ?? 0;
    }
    input.putSamples(block, 0, n);
    drain();
  }
  return [outL, outR];
}
