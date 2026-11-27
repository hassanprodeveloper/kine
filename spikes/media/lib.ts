// Shared helpers for the S3 media spikes. Node 24 type stripping; no deps.
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';

export function spikeOut(): string {
  if (process.env.KINE_SPIKE_OUT) return process.env.KINE_SPIKE_OUT;
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim();
  return join(dirname(common), '.spike-out');
}

export function mediaDir(): string {
  const d = join(spikeOut(), 'media');
  mkdirSync(d, { recursive: true });
  return d;
}

function bin(name: 'ffmpeg' | 'ffprobe', platform: string): string {
  const env = process.env[name === 'ffmpeg' ? 'KINE_SPIKE_FFMPEG' : 'KINE_SPIKE_FFPROBE'];
  if (env) return env;
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  const dir = platform === 'win32' ? `win32-${arch}` : `darwin-${arch}`;
  return join(spikeOut(), 'ffmpeg', dir, 'bin', name + (platform === 'win32' ? '.exe' : ''));
}
export const ffmpegPath = (platform: string = process.platform): string => bin('ffmpeg', platform);
export const ffprobePath = (platform: string = process.platform): string => bin('ffprobe', platform);

export const SPAWN_FLAGS = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1'];

export function parseProgress(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const i = line.indexOf('=');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

export interface RunResult { code: number | null; wallSec: number; stderr: string; lastProgress: Record<string, string> }

/** spawn(ffmpeg, args, {shell:false}); `args` already carry SPAWN_FLAGS. */
export function run(args: string[], bin: string = ffmpegPath()): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint();
    const child = spawn(bin, args, { shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    let buf = '';
    let last: Record<string, string> = {};
    child.stdout.on('data', (d: Buffer) => {
      buf += d.toString();
      const blocks = buf.split(/progress=\w+\n/);
      if (blocks.length > 1) {
        last = parseProgress(blocks[blocks.length - 2] ?? '');
        buf = blocks[blocks.length - 1] ?? '';
      }
    });
    child.stderr.on('data', (d: Buffer) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      resolve({ code, wallSec: Number(process.hrtime.bigint() - t0) / 1e9, stderr, lastProgress: last });
    });
  });
}

export interface Probe { width: number; height: number; fps: string; hasAudio: boolean; durationSec: number; vcodec: string; profile?: string; pixFmt?: string; acodec?: string; sampleRate?: number; bitRate?: number; formatName?: string }

export function probe(file: string): Probe {
  const j = JSON.parse(execFileSync(ffprobePath(), ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], { encoding: 'utf8' }));
  const v = j.streams.find((s: { codec_type: string }) => s.codec_type === 'video');
  const a = j.streams.find((s: { codec_type: string }) => s.codec_type === 'audio');
  return {
    width: v.width, height: v.height, fps: v.avg_frame_rate, hasAudio: !!a,
    durationSec: Number(j.format.duration), vcodec: v.codec_name, profile: v.profile, pixFmt: v.pix_fmt,
    acodec: a?.codec_name, sampleRate: a ? Number(a.sample_rate) : undefined,
    bitRate: Number(j.format.bit_rate), formatName: j.format.format_name,
  };
}

/** Top-level MP4/MOV atom order, e.g. ['ftyp','moov','mdat']. 64-bit sizes handled. */
export function topLevelAtoms(file: string): string[] {
  const fd = openSync(file, 'r');
  const size = statSync(file).size;
  const atoms: string[] = [];
  try {
    let pos = 0;
    const h = Buffer.alloc(16);
    while (pos + 8 <= size) {
      readSync(fd, h, 0, 16, pos);
      let len = h.readUInt32BE(0);
      atoms.push(h.toString('latin1', 4, 8));
      if (len === 1) len = Number(h.readBigUInt64BE(8));
      else if (len === 0) len = size - pos;
      if (len < 8) break;
      pos += len;
    }
  } finally { closeSync(fd); }
  return atoms;
}

export const isFaststart = (atoms: string[]): boolean => atoms.indexOf('moov') !== -1 && atoms.indexOf('moov') < atoms.indexOf('mdat');

export function encoderList(): string {
  return execFileSync(ffmpegPath(), ['-hide_banner', '-encoders'], { encoding: 'utf8' });
}

export function hasEncoder(name: string, list: string = encoderList()): boolean {
  return new RegExp(`\\s${name}\\s`).test(list);
}

/** Machine-readable "did not run" record so an absent encoder never looks like a pass. */
export function notRunJson(what: string, reason: string): string {
  return JSON.stringify({ status: 'NOT RUN', what, reason });
}

export { existsSync };
