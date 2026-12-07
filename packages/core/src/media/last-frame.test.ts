import { mkdtempSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { FfmpegRunner } from './ffmpeg';
import { lastFrameArgs, lastFrameRelPath } from './last-frame';

describe('lastFrameRelPath', () => {
  it('maps a take file to keyframes/last_T{NN}.png beside it', () => {
    expect(lastFrameRelPath('scenes/S012_roof/SH03/takes/T02_std_480p_seedance-2-5.mp4')).toBe('scenes/S012_roof/SH03/keyframes/last_T02.png');
    expect(lastFrameRelPath('proxies/A1.mp4')).toBeNull();
  });
});

const exe = process.platform === 'win32' ? '.exe' : '';
const bundleDir = process.env.KINE_FFMPEG_DIR ? join(process.env.KINE_FFMPEG_DIR, 'bin') : '';
const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundled = bundleDir && works(join(bundleDir, `ffmpeg${exe}`)) ? join(bundleDir, `ffmpeg${exe}`) : '';
const ffmpegPath = bundled || (works('ffmpeg') ? 'ffmpeg' : '');
const ffprobePath = bundled ? join(bundleDir, `ffprobe${exe}`) : 'ffprobe';

describe.skipIf(ffmpegPath === '')('lastFrameArgs (real ffmpeg)', () => {
  it('the PNG is the final frame (red for 1 s, then blue), written atomically', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'kine-last-'));
    const clip = join(dir, 'clip.mp4');
    const mk = spawnSync(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'color=c=red:s=64x64:d=1:r=10', '-f', 'lavfi', '-i', 'color=c=blue:s=64x64:d=1:r=10', '-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p', '-c:v', 'libx264', clip]);
    expect(mk.status, String(mk.stderr)).toBe(0);
    const runner = new FfmpegRunner({
      process: { spawn: async (file: string, args: string[]) => { const r = spawnSync(file, args, { encoding: 'utf8' }); return { code: r.status, signal: null, stdout: r.stdout, stderr: r.stderr }; } } as never,
      ffmpegPath,
      ffprobePath,
      platform: 'linux',
    });
    const final = join(dir, 'last_T01.png');
    const tmp = join(dir, 'last_T01.tmp.png');
    await runner.renderAtomic({ tmpAbs: tmp, finalAbs: final, args: lastFrameArgs(clip, tmp), check: (p) => expect(p.vcodec).toBe('png') });
    expect(existsSync(tmp)).toBe(false);
    expect(readdirSync(dir).sort()).toEqual(['clip.mp4', 'last_T01.png']);
    const px = spawnSync(ffmpegPath, ['-v', 'error', '-i', final, '-vf', 'crop=1:1:32:32', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']).stdout;
    expect(px[2]).toBeGreaterThan(200); // blue
    expect(px[0]).toBeLessThan(60); // not red
  });
});
