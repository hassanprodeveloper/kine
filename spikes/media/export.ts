// S3.3: export encodes (10 §7). Usage:
//   node spikes/media/export.ts --format <prores422|prores422hq|hevc> [--dry-run] [--platform win32] [--input f]
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { existsSync, renameSync, statSync, rmSync, mkdirSync } from 'node:fs';
import { SPAWN_FLAGS, ffmpegPath, mediaDir, run, probe, encoderList, hasEncoder, notRunJson } from './lib.ts';

export type ExportFormat = 'prores422' | 'prores422hq' | 'hevc';

/** 10 §7: ProRes via prores_ks profile 2/3 + PCM s16le 48 kHz; H.265 hw encoder, -tag:v hvc1, AAC 320k, ~20 Mbps. */
export function exportArgs(format: ExportFormat, platform: string, input: string, output: string): string[] {
  const a = [...SPAWN_FLAGS, '-y', '-i', input];
  if (format === 'hevc') {
    const enc = platform === 'win32' ? 'hevc_mf' : 'hevc_videotoolbox';
    a.push('-c:v', enc, '-b:v', '20M', '-tag:v', 'hvc1', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart');
  } else {
    a.push('-c:v', 'prores_ks', '-profile:v', format === 'prores422' ? '2' : '3', '-c:a', 'pcm_s16le', '-ar', '48000');
  }
  a.push(output);
  return a;
}

function flag(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const format = flag('--format') as ExportFormat | undefined;
  if (format !== 'prores422' && format !== 'prores422hq' && format !== 'hevc') {
    console.error('usage: export.ts --format <prores422|prores422hq|hevc> [--dry-run] [--platform win32] [--input f]');
    process.exitCode = 1;
    return;
  }
  const platform = flag('--platform') ?? process.platform;
  const input = flag('--input') ?? join(mediaDir(), 'source-prores422hq-1080p24-60s.mov');
  const ext = format === 'hevc' ? 'mp4' : 'mov';
  const encoder = format === 'hevc' ? (platform === 'win32' ? 'hevc_mf' : 'hevc_videotoolbox') : 'prores_ks';
  const dir = join(mediaDir(), 'export');
  mkdirSync(dir, { recursive: true });
  const outFinal = join(dir, `export-${format}.${ext}`);
  const outTmp = join(dir, `export-${format}.tmp.${ext}`); // 10 §4
  const args = exportArgs(format, platform, input, outTmp);
  if (process.argv.includes('--dry-run')) { console.log(ffmpegPath(platform), args.join(' ')); return; }
  if (!existsSync(ffmpegPath(platform))) { console.log(notRunJson(format, `ffmpeg not found at ${ffmpegPath(platform)}`)); process.exitCode = 1; return; }
  if (!existsSync(input)) { console.log(notRunJson(format, `source missing (${input}); run proxy.ts make-source`)); process.exitCode = 1; return; }
  if (!hasEncoder(encoder, encoderList())) { console.log(notRunJson(format, `encoder ${encoder} absent from this ffmpeg build`)); process.exitCode = 1; return; }
  rmSync(outTmp, { force: true });
  const r = await run(args, ffmpegPath(platform));
  if (r.code !== 0) { console.log(JSON.stringify({ status: 'FAILED', format, code: r.code, stderr: r.stderr.trim() })); process.exitCode = 1; return; }
  const o = probe(outTmp);
  renameSync(outTmp, outFinal);
  console.log(JSON.stringify({ status: 'OK', format, encoder, wallSec: +r.wallSec.toFixed(2), speedX: +(o.durationSec / r.wallSec).toFixed(2), ffmpegSpeed: r.lastProgress.speed,
    output: { file: outFinal, bytes: statSync(outFinal).size, vcodec: o.vcodec, profile: o.profile, pixFmt: o.pixFmt, acodec: o.acodec, sampleRate: o.sampleRate, width: o.width, height: o.height, fps: o.fps, durationSec: o.durationSec, bitRateKbps: Math.round((o.bitRate ?? 0) / 1000) } }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
