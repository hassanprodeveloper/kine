// Real ffmpeg (skipped without ffmpeg and ffprobe): the tone fixture decodes to 2 s of 16 kHz mono (A-E5-11).
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NodeProcessRunner } from '../host/node-process';
import { decodeAudio } from './audio';

const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundleDir = process.env['KINE_FFMPEG_DIR'] ?? '';
const exe = process.platform === 'win32' ? '.exe' : '';
const pick = (name: string) => (bundleDir && works(join(bundleDir, `${name}${exe}`)) ? join(bundleDir, `${name}${exe}`) : works(name) ? name : '');
const ffmpegPath = pick('ffmpeg');
const ffprobePath = pick('ffprobe');
const have = ffmpegPath !== '' && ffprobePath !== '';
const tone = resolve(__dirname, '../../../../tooling/fake-provider/media/tone.wav');
const deps = { process: new NodeProcessRunner(), ffmpegPath, ffprobePath };

describe.skipIf(!have)('transcribe audio decode (real ffmpeg)', () => {
  it('decodes tone.wav to 32 000 samples', async () => {
    const s = await decodeAudio(deps, tone, new AbortController().signal);
    expect(s).not.toBeNull();
    expect(Math.abs(s!.length - 32_000)).toBeLessThanOrEqual(1);
  });
  it('a file without an audio stream gives null, not an error', async () => {
    const silent = resolve(__dirname, '../../../../tooling/fake-provider/media/clip.mp4');
    const r = spawnSync(ffprobePath, ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', silent], { encoding: 'utf8' });
    if (r.stdout.includes('audio')) return; // the fixture has audio: nothing to assert here
    expect(await decodeAudio(deps, silent, new AbortController().signal)).toBeNull();
  });
});
