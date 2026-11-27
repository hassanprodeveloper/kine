// S3.2: ProRes MOV -> proxy (10 §5). Usage:
//   node spikes/media/proxy.ts make-source
//   node spikes/media/proxy.ts proxy --encoder <h264_videotoolbox|h264_mf|libvpx-vp9> [--dry-run] [--platform win32] [--runs 3] [--input f]
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, renameSync, statSync, rmSync } from 'node:fs';
import { SPAWN_FLAGS, ffmpegPath, mediaDir, run, probe, topLevelAtoms, isFaststart, encoderList, parseProgress } from './lib.ts';
import type { Probe } from './lib.ts';

export { parseProgress };

export type Encoder = 'h264_videotoolbox' | 'h264_mf' | 'libvpx-vp9';
const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/** 10 §5: long edge 1280 (960 if source <= 720p); never upscale. "720p" = short edge <= 720. */
export function proxyTarget(w: number, h: number): { width: number; height: number } {
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  const cap = short <= 720 ? 960 : 1280;
  const f = Math.min(1, cap / long);
  return { width: f === 1 ? w : even(w * f), height: f === 1 ? h : even(h * f) };
}

export function proxyArgs(p: Pick<Probe, 'width' | 'height' | 'fps' | 'hasAudio'>, encoder: Encoder, input: string, output: string, vp9Audio: 'libopus' | 'opus' = 'libopus'): string[] {
  const { width, height } = proxyTarget(p.width, p.height);
  const a = [...SPAWN_FLAGS, '-y', '-i', input, '-vf', `scale=${width}:${height}`, '-r', p.fps];
  if (encoder === 'libvpx-vp9') {
    a.push('-c:v', 'libvpx-vp9', '-b:v', '3M', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1');
    if (p.hasAudio) a.push('-c:a', vp9Audio, '-b:a', '128k', '-ac', '2', ...(vp9Audio === 'opus' ? ['-strict', '-2'] : []));
    else a.push('-an');
  } else {
    a.push('-c:v', encoder, '-b:v', '3M');
    if (p.hasAudio) a.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2');
    else a.push('-an');
    a.push('-movflags', '+faststart');
  }
  a.push(output);
  // -nostdin must be first per 10 §5 flag list; SPAWN_FLAGS starts with it.
  return a;
}

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const SOURCE = (): string => join(mediaDir(), 'source-prores422hq-1080p24-60s.mov');

async function makeSource(dry: boolean): Promise<void> {
  const out = SOURCE();
  const args = [...SPAWN_FLAGS, '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=24:duration=60', '-f', 'lavfi', '-i', 'sine=frequency=440:sample_rate=48000:duration=60',
    '-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p10le', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', '-t', '60', out];
  console.log(ffmpegPath(), args.join(' '));
  if (dry) return;
  const r = await run(args);
  if (r.code !== 0) throw new Error(`make-source failed: ${r.stderr}`);
  const p = probe(out);
  console.log(JSON.stringify({ out, wallSec: r.wallSec, bytes: statSync(out).size, probe: p }, null, 2));
  if (p.vcodec !== 'prores' || p.profile !== 'HQ' || p.width !== 1920 || p.height !== 1080 || p.fps !== '24/1' || p.acodec !== 'pcm_s16le' || p.sampleRate !== 48000) throw new Error('source probe mismatch');
  console.log('source probe OK');
}

async function proxyCmd(dry: boolean): Promise<void> {
  const encoder = (flag('--encoder') ?? 'h264_videotoolbox') as Encoder;
  const platform = flag('--platform') ?? process.platform;
  const runs = Number(flag('--runs') ?? 3);
  const input = flag('--input') ?? SOURCE();
  const ext = encoder === 'libvpx-vp9' ? 'webm' : 'mp4';
  const outFinal = join(mediaDir(), `proxy-${encoder}.${ext}`);
  const outTmp = join(mediaDir(), `proxy-${encoder}.tmp.${ext}`); // 10 §4: write <target>.tmp.<ext> -> probe -> rename
  let p: Pick<Probe, 'width' | 'height' | 'fps' | 'hasAudio'> & { durationSec?: number } = { width: 1920, height: 1080, fps: '24/1', hasAudio: true, durationSec: 60 };
  if (dry) {
    console.log(`(dry-run, nominal 1080p24 source) ${ffmpegPath(platform)}`, proxyArgs(p, encoder, input, outTmp).join(' '));
    return;
  }
  if (!existsSync(ffmpegPath(platform))) { console.log(`NOT RUN: ffmpeg not found at ${ffmpegPath(platform)}`); return; }
  if (!existsSync(input)) { console.log(`NOT RUN: source missing (${input}); run make-source`); return; }
  const enc = encoderList();
  if (!new RegExp(`\\s${encoder}\\s`).test(enc)) { console.log(`NOT RUN: encoder ${encoder} absent from this ffmpeg build`); return; }
  p = probe(input);
  const vp9Audio = /\slibopus\s/.test(enc) ? 'libopus' : 'opus';
  const args = proxyArgs(p, encoder, input, outTmp, vp9Audio);
  console.log(ffmpegPath(platform), args.join(' '));
  const results = [];
  for (let i = 0; i < runs; i++) {
    rmSync(outTmp, { force: true });
    const r = await run(args, ffmpegPath(platform));
    if (r.code !== 0) { console.log(`FAILED run ${i + 1}: code ${r.code} ${r.stderr.trim()}`); process.exitCode = 1; return; }
    results.push({ run: i + 1, wallSec: +r.wallSec.toFixed(2), speedX: +((p.durationSec ?? 60) / r.wallSec).toFixed(2), ffmpegSpeed: r.lastProgress.speed });
  }
  const o = probe(outTmp);
  const faststart = ext === 'mp4' ? isFaststart(topLevelAtoms(outTmp)) : null;
  renameSync(outTmp, outFinal);
  console.log(JSON.stringify({ encoder, results, output: { file: outFinal, bytes: statSync(outFinal).size, vcodec: o.vcodec, acodec: o.acodec, width: o.width, height: o.height, fps: o.fps, durationSec: o.durationSec, bitRateKbps: Math.round((o.bitRate ?? 0) / 1000), faststartMoovBeforeMdat: faststart, vp9Audio: encoder === 'libvpx-vp9' ? vp9Audio : undefined } }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dry = process.argv.includes('--dry-run');
  const cmd = process.argv[2];
  if (cmd === 'make-source') await makeSource(dry);
  else if (cmd === 'proxy') await proxyCmd(dry);
  else { console.error('usage: proxy.ts make-source|proxy --encoder <enc> [--dry-run]'); process.exitCode = 1; }
  if (!existsSync(mediaDir())) mkdirSync(mediaDir());
}
