// Real ffmpeg (skipped without ffmpeg and ffprobe): pins the filter log formats the parsers rely on. Clips are made with `lavfi`.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { FfmpegRunner } from '../media/ffmpeg';
import { evaluateQc, measureQc } from './checks';
import { QC_THRESHOLDS } from './thresholds';

const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundleDir = process.env['KINE_FFMPEG_DIR'] ?? '';
const exe = process.platform === 'win32' ? '.exe' : '';
const pick = (name: string) => (bundleDir && works(join(bundleDir, `${name}${exe}`)) ? join(bundleDir, `${name}${exe}`) : works(name) ? name : '');
const ffmpegPath = pick('ffmpeg');
const ffprobePath = pick('ffprobe');
const haveFfmpeg = ffmpegPath !== '' && ffprobePath !== '';
const dir = mkdtempSync(join(tmpdir(), 'kine-qc-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const proc = { spawn: async (file: string, args: string[]) => { const x = spawnSync(file, args, { encoding: 'utf8' }); return { code: x.status, signal: null, stdout: x.stdout, stderr: x.stderr }; } };
const runner = new FfmpegRunner({ process: proc as never, ffmpegPath, ffprobePath, platform: 'linux' });
const make = (name: string, args: string[]): string => {
  const out = join(dir, name);
  const r = spawnSync(ffmpegPath, ['-y', '-loglevel', 'error', ...args, '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-c:a', 'aac', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return out;
};
const qc = async (file: string, shotSec: number) => {
  const m = await measureQc({ runner, process: proc, ffmpegPath }, { videoAbs: file });
  return { m, findings: evaluateQc(m, { duration_sec: shotSec }, QC_THRESHOLDS) };
};
const SINE = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=3'];

describe.skipIf(!haveFfmpeg)('qc checks (real ffmpeg)', () => {
  it('finds 1 s of black in the middle of a 3 s clip', async () => {
    const f = make('black.mp4', ['-f', 'lavfi', '-i', 'color=c=gray:size=320x180:rate=24:duration=3', '-vf', "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='between(t,1,2)'"]);
    const { findings } = await qc(f, 3);
    const black = findings.filter((x) => x.check === 'black_frames');
    expect(black).toHaveLength(1);
    expect(Math.abs(black[0]!.atMs! - 1000)).toBeLessThan(150);
  });
  it('flags a 4 s clip on a 2 s shot', async () => {
    const f = make('long.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=4']);
    expect((await qc(f, 2)).findings.map((x) => x.check)).toContain('duration_mismatch');
  });
  it('finds a silent middle in a sine clip', async () => {
    const f = make('gap.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=4', '-f', 'lavfi', '-i', "sine=frequency=440:duration=4,volume=enable='between(t,1,3)':volume=0", '-shortest']);
    const { findings } = await qc(f, 4);
    expect(findings.map((x) => x.check)).toContain('silence_gap');
  });
  it('a clean clip has no finding', async () => {
    const f = make('clean.mp4', ['-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=3', ...SINE.slice(0, 2), '-i', 'sine=frequency=440:duration=3,volume=2', '-shortest']);
    const { m, findings } = await qc(f, 3);
    expect(m.integratedLufs).not.toBeNull();
    expect(findings).toEqual([]);
  });
});
