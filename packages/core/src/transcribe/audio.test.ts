// decodeAudio with a fake process (no ffmpeg): args, no-audio, the 4 h limit and the sample read-back.
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ProcessRunner } from '../host/ports';
import { decodeAudio, decodeArgs } from './audio';

const fake = (probe: object, samples = new Float32Array([0.5, -0.5, 0.25])) => {
  const calls: { file: string; args: string[] }[] = [];
  const process: ProcessRunner = {
    async spawn(file, args) {
      calls.push({ file, args });
      if (file === 'ffprobe') return { code: 0, signal: null, stdout: JSON.stringify(probe), stderr: '' };
      writeFileSync(args[args.length - 1]!, Buffer.from(samples.buffer));
      return { code: 0, signal: null, stdout: '', stderr: '' };
    },
  };
  return { deps: { process, ffmpegPath: 'ffmpeg', ffprobePath: 'ffprobe' }, calls };
};
const sig = () => new AbortController().signal;

describe('decodeAudio', () => {
  it('decodes with the E8-T01a args and reads the samples back', async () => {
    const { deps, calls } = fake({ format: { duration: '1.5' }, streams: [{ codec_type: 'video' }, { codec_type: 'audio' }] });
    const s = await decodeAudio(deps, '/a/b.mp4', sig());
    expect(Array.from(s!)).toEqual([0.5, -0.5, 0.25]);
    const a = calls[1]!.args;
    expect(a.slice(0, 1)).toEqual(['-nostdin']);
    expect(a.join(' ')).toContain('-i /a/b.mp4 -vn -ac 1 -ar 16000 -f f32le');
    expect(decodeArgs('/x', '/o').at(-1)).toBe('/o');
  });
  it('no audio stream: null and no ffmpeg call', async () => {
    const { deps, calls } = fake({ format: { duration: '3' }, streams: [{ codec_type: 'video' }] });
    expect(await decodeAudio(deps, '/a.mp4', sig())).toBeNull();
    expect(calls).toHaveLength(1);
  });
  it('refuses audio longer than 4 hours', async () => {
    const { deps } = fake({ format: { duration: String(4 * 3600 + 1) }, streams: [{ codec_type: 'audio' }] });
    await expect(decodeAudio(deps, '/a.wav', sig())).rejects.toThrow('Audio longer than 4 hours');
  });
});
