import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { wavOf } from './__fixtures__/wav';
import { convertVoiceRef, voiceRefArgs, wavDurationSec } from './voice-ref';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-voice-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const runnerOf = (sec: number) => ({ run: async (args: string[]) => void writeFileSync(args[args.length - 1]!, wavOf(sec)) });

describe('voice ref conversion', () => {
  it('reads the length from the WAV header', () => expect(wavDurationSec(wavOf(3.5))).toBeCloseTo(3.5, 3));
  it('asks ffmpeg for pcm_s16le 48 kHz WAV, capped at 16 s', () => {
    const a = voiceRefArgs('in.mp3', 'out.wav');
    expect(a).toEqual(expect.arrayContaining(['pcm_s16le', '48000', 'wav', '16']));
  });
  it('accepts 2-15 s and keeps the file', async () => {
    const tmp = join(dir, 'o.tmp.wav');
    expect((await convertVoiceRef(runnerOf(5), { inputAbs: 'x.mp3', tmpAbs: tmp })).durationSec).toBeCloseTo(5, 3);
    expect(existsSync(tmp)).toBe(true);
  });
  it('refuses 1 s and 20 s (cut to 16 s) with a plain message and removes the temp file', async () => {
    const tmp = join(dir, 'o.tmp.wav');
    await expect(convertVoiceRef(runnerOf(1), { inputAbs: 'x', tmpAbs: tmp })).rejects.toMatchObject({ message: expect.stringContaining('too short') });
    await expect(convertVoiceRef(runnerOf(16), { inputAbs: 'x', tmpAbs: tmp })).rejects.toMatchObject({ message: expect.stringContaining('longer than 15') });
    expect(existsSync(tmp)).toBe(false);
  });
  it('turns an ffmpeg failure into a plain message', async () => {
    await expect(convertVoiceRef({ run: async () => Promise.reject(new Error('boom')) }, { inputAbs: 'x', tmpAbs: join(dir, 't.wav') })).rejects.toMatchObject({ message: expect.stringContaining('could not be read') });
  });
});
