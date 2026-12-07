import { existsSync, mkdtempSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { frameTimesMs, sampleFrames, frameArgs } from './sample-frames';

const fake = () => {
  const calls: string[][] = [];
  return {
    calls,
    run: async (args: string[]) => {
      calls.push(args);
      writeFileSync(args[args.length - 1]!, 'jpg');
    },
  };
};

describe('frameTimesMs', () => {
  it('6 ascending evenly spaced times by default', () => {
    const t = frameTimesMs(6000);
    expect(t).toEqual([500, 1500, 2500, 3500, 4500, 5500]);
  });
  it('includes the pinned time, sorted, clamped and de-duplicated', () => {
    expect(frameTimesMs(6000, 6, 2000)).toEqual([500, 1500, 2000, 2500, 3500, 4500, 5500]);
    expect(frameTimesMs(6000, 6, 99999).at(-1)).toBe(5999);
    expect(frameTimesMs(6000, 6, 500)).toHaveLength(6);
  });
});

describe('sampleFrames (fake runner)', () => {
  it('writes NN.jpg atomically, then reuses on the second call', async () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'kine-frames-')), 'keyframes/frames/T1');
    const r = fake();
    const a = await sampleFrames(r, { videoAbs: '/v.mp4', framesDirAbs: dir, durationMs: 6000, frameMs: 2000 });
    expect(a.reused).toBe(false);
    expect(a.frames.map((f) => f.timeMs)).toEqual([500, 1500, 2000, 2500, 3500, 4500, 5500]);
    expect(readdirSync(dir).sort()).toEqual(['01.jpg', '02.jpg', '03.jpg', '04.jpg', '05.jpg', '06.jpg', '07.jpg', 'frames.json']);
    expect(r.calls).toHaveLength(7);
    expect(r.calls[2]).toEqual(frameArgs('/v.mp4', join(dir, '03.tmp.jpg'), 2000));
    const b = await sampleFrames(r, { videoAbs: '/v.mp4', framesDirAbs: dir, durationMs: 6000, frameMs: 2000 });
    expect(b.reused).toBe(true);
    expect(r.calls).toHaveLength(7);
  });
  it('a different pinned time re-samples', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kine-frames-'));
    const r = fake();
    await sampleFrames(r, { videoAbs: '/v.mp4', framesDirAbs: dir, durationMs: 6000 });
    const b = await sampleFrames(r, { videoAbs: '/v.mp4', framesDirAbs: dir, durationMs: 6000, frameMs: 1000 });
    expect(b.reused).toBe(false);
  });
});

// Real ffmpeg on the repo fixture clip. Binary: <KINE_FFMPEG_DIR>/bin first, then PATH.
// Skipped locally when none is found; in CI with KINE_FFMPEG_DIR set (provisioned bundle) it fails instead (PL-72).
const exe = process.platform === 'win32' ? '.exe' : '';
const bundleDir = process.env.KINE_FFMPEG_DIR ? join(process.env.KINE_FFMPEG_DIR, 'bin') : '';
const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundled = bundleDir && works(join(bundleDir, `ffmpeg${exe}`)) ? join(bundleDir, `ffmpeg${exe}`) : '';
const ffmpegPath = bundled || (works('ffmpeg') ? 'ffmpeg' : '');
const ffprobePath = bundled ? join(bundleDir, `ffprobe${exe}`) : 'ffprobe';
const hasFfmpeg = ffmpegPath !== '';
const mustHaveFfmpeg = Boolean(process.env.CI) && Boolean(process.env.KINE_FFMPEG_DIR);

describe('ffmpeg readiness (CI)', () => {
  it.skipIf(!mustHaveFfmpeg)('the provisioned ffmpeg is found', () => {
    expect(hasFfmpeg, `no ffmpeg in KINE_FFMPEG_DIR=${process.env.KINE_FFMPEG_DIR} or on PATH`).toBe(true);
  });
});

describe.skipIf(!hasFfmpeg)('sampleFrames (real ffmpeg, tooling/fake-provider/media/clip.mp4)', () => {
  it('6 files at ascending times incl. the pinned one; second call does no work', async () => {
    const { FfmpegRunner } = await import('./ffmpeg');
    const clip = resolve(__dirname, '../../../../tooling/fake-provider/media/clip.mp4');
    const process = {
      spawn: async (file: string, args: string[]) => {
        const r = spawnSync(file, args, { encoding: 'utf8' });
        return { code: r.status, signal: null, stdout: r.stdout, stderr: r.stderr };
      },
    };
    const runner = new FfmpegRunner({ process: process as never, ffmpegPath, ffprobePath, platform: 'linux' });
    const probe = await runner.probe(clip);
    const dir = join(mkdtempSync(join(tmpdir(), 'kine-frames-')), 'frames');
    const pin = Math.floor((probe.durationMs ?? 1000) / 3);
    const a = await sampleFrames(runner, { videoAbs: clip, framesDirAbs: dir, durationMs: probe.durationMs ?? 1000, frameMs: pin });
    expect(a.frames.length).toBeGreaterThanOrEqual(6);
    expect(a.frames.every((f) => existsSync(f.abs))).toBe(true);
    expect(a.frames.map((f) => f.timeMs)).toContain(pin);
    expect([...a.frames.map((f) => f.timeMs)]).toEqual([...a.frames.map((f) => f.timeMs)].sort((x, y) => x - y));
    expect((await sampleFrames(runner, { videoAbs: clip, framesDirAbs: dir, durationMs: probe.durationMs ?? 1000, frameMs: pin })).reused).toBe(true);
  });
});
