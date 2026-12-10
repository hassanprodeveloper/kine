// Contract test (A-E4-3, ED/OPEN §3): cut, encode and concat against real ffmpeg; skipped without it.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { TICKS_PER_SECOND } from '@kine/schema';
import type { EditorExportPlan } from '../editor/export-plan';
import { editorRenderArgs, renderEditorFast } from './editor-export';
import { encoderFor } from './export';
import { FfmpegRunner } from './ffmpeg';

const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const bundleDir = process.env['KINE_FFMPEG_DIR'] ?? '';
const exe = process.platform === 'win32' ? '.exe' : '';
const ffmpegPath = bundleDir && works(join(bundleDir, `ffmpeg${exe}`)) ? join(bundleDir, `ffmpeg${exe}`) : works('ffmpeg') ? 'ffmpeg' : '';
const ffprobePath = bundleDir && ffmpegPath.startsWith(bundleDir) ? join(bundleDir, `ffprobe${exe}`) : 'ffprobe';
const dir = mkdtempSync(join(tmpdir(), 'kine-editor-export-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe.skipIf(ffmpegPath === '')('renderEditorFast (real ffmpeg)', () => {
  it('three 2 s clips, the middle trimmed to 1 s: 5.000 s and 120 frames', async () => {
    const proc = { spawn: async (file: string, args: string[]) => { const x = spawnSync(file, args, { encoding: 'utf8', maxBuffer: 1 << 26 }); return { code: x.status, signal: null, stdout: x.stdout, stderr: x.stderr }; } };
    const runner = new FfmpegRunner({ process: proc as never, ffmpegPath, ffprobePath, platform: 'linux' });
    const files = ['a', 'b', 'c'].map((n) => join(dir, `${n}.mp4`));
    for (const f of files) {
      expect(spawnSync(ffmpegPath, ['-y', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=24:duration=2', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-c:v', 'mpeg4', '-c:a', 'aac', '-shortest', f]).status).toBe(0);
    }
    const hasH264 = encoderFor('mp4_h264', process.platform) !== null && spawnSync(ffmpegPath, ['-hide_banner', '-encoders']).stdout.toString().includes(encoderFor('mp4_h264', process.platform)!);
    const format = hasH264 ? 'mp4_h264' : 'mov_prores_422';
    const T = TICKS_PER_SECOND;
    const seg = (i: number, start: number, inT: number, dur: number) => ({ elementId: `e${i}`, assetId: String(i), startTicks: start * T, inTicks: inT * T, durationTicks: dur * T });
    const plan: EditorExportPlan = { path: 'fast', reasons: [], durationTicks: 5 * T, durationFrames: 120, segments: [seg(0, 0, 0, 2), seg(1, 2, 0.5, 1), seg(2, 3, 0, 2)] };
    const out = join(dir, 'out');
    const ticks: number[] = [];
    const result = await renderEditorFast({ runner, platform: process.platform, assetAbs: (id) => files[Number(id)]!, base: 'Film' }, plan, 24, out, format, new AbortController().signal, (d, f) => ticks.push(d + f));
    const probe = await runner.probe(result);
    expect(result.endsWith(hasH264 ? 'Film.mp4' : 'Film.mov')).toBe(true);
    expect(Math.abs((probe.durationMs ?? 0) - 5000)).toBeLessThanOrEqual(1000 / 24 + 1);
    const frames = spawnSync(ffprobePath, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', result], { encoding: 'utf8' }).stdout.trim();
    console.info(`editor-export contract: duration ${probe.durationMs} ms, frames ${frames}, format ${format}`);
    expect(Number(frames)).toBe(120);
    expect(spawnSync('ls', [out], { encoding: 'utf8' }).stdout.trim()).toBe(hasH264 ? 'Film.mp4' : 'Film.mov');
  }, 120_000);
});

describe.skipIf(ffmpegPath === '')('editorRenderArgs (real ffmpeg, A-E4-5)', () => {
  it('48 RGBA frames on stdin and 2 s of silence give 48 frames out (no -nostdin)', () => {
    const hasH264 = encoderFor('mp4_h264', process.platform) !== null && spawnSync(ffmpegPath, ['-hide_banner', '-encoders']).stdout.toString().includes(encoderFor('mp4_h264', process.platform)!);
    const format = hasH264 ? 'mp4_h264' : 'mov_prores_422';
    const audioAbs = join(dir, 'audio.pcm');
    writeFileSync(audioAbs, Buffer.alloc(48000 * 2 * 2 * 2));
    const outAbs = join(dir, `render.${hasH264 ? 'mp4' : 'mov'}`);
    const w = 320;
    const h = 180;
    const frames = Buffer.concat(Array.from({ length: 48 }, (_, i) => Buffer.alloc(w * h * 4, i * 5)));
    const args = editorRenderArgs(format, { width: w, height: h, fps: 24 }, audioAbs, outAbs, process.platform);
    expect(args).not.toContain('-nostdin');
    const r = spawnSync(ffmpegPath, args, { input: frames, maxBuffer: 1 << 26 });
    expect(r.status, r.stderr.toString()).toBe(0);
    const n = spawnSync(ffprobePath, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', outAbs], { encoding: 'utf8' }).stdout.trim();
    const version = spawnSync(ffmpegPath, ['-version'], { encoding: 'utf8' }).stdout.split('\n')[0];
    console.info(`editor-render contract: frames ${n}, format ${format}, ${version}`);
    expect(Number(n)).toBe(48);
  }, 120_000);
});
