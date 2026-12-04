// Real ffmpeg (skipped without ffmpeg and ffprobe): a 3 s testsrc clip gives a 1280 px contact sheet and a 1600 px strip, no .tmp left.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FfmpegRunner } from '../media/ffmpeg';
import { writeReviewSheets } from '../media/review-sheets';

const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundleDir = process.env['KINE_FFMPEG_DIR'] ?? '';
const exe = process.platform === 'win32' ? '.exe' : '';
const pick = (name: string) => (bundleDir && works(join(bundleDir, `${name}${exe}`)) ? join(bundleDir, `${name}${exe}`) : works(name) ? name : '');
const ffmpegPath = pick('ffmpeg');
const ffprobePath = pick('ffprobe');
const haveFfmpeg = ffmpegPath !== '' && ffprobePath !== '';
const dir = mkdtempSync(join(tmpdir(), 'kine-sheet-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const proc = { spawn: async (file: string, args: string[]) => { const x = spawnSync(file, args, { encoding: 'utf8' }); return { code: x.status, signal: null, stdout: x.stdout, stderr: x.stderr }; } };

describe.skipIf(!haveFfmpeg)('review sheets (real ffmpeg)', () => {
  it('writes contact.jpg (1280 wide) and strip_01.jpg (1600 wide) atomically', async () => {
    const runner = new FfmpegRunner({ process: proc as never, ffmpegPath, ffprobePath, platform: 'linux' });
    const video = join(dir, 'in.mp4');
    const r = spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=24:duration=3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', video], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    const dirAbs = join(dir, 'review', 'T1');
    const out = await writeReviewSheets(runner, { videoAbs: video, dirAbs, durationMs: 3000, momentsMs: [1500] });
    expect(out.strips).toEqual([join(dirAbs, 'strip_01.jpg')]);
    expect((await runner.probe(out.contactSheet)).width).toBe(1280);
    expect((await runner.probe(out.strips[0]!)).width).toBe(1600);
    expect(readdirSync(dirAbs).filter((n) => n.includes('.tmp'))).toEqual([]);
    expect(existsSync(join(dirAbs, 'contact.jpg'))).toBe(true);
  });
});
