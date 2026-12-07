// V9-T03: free media checks of a shot video take with the bundled ffmpeg (Q-V9-3, docs/research/2026-12-04/V9-T03.md).
// Filter log formats (blackdetect, silencedetect, ebur128) come from the ffmpeg n9.0.2 sources; the line prefix `[filter @ 0x..]` is
// UNVERIFIED, so parsers match the payload text only. Pinned against a real binary by checks.ffmpeg.test.ts.
import type { QcFinding } from '@kine/schema';
import type { ProcessRunner } from '../host/ports';
import type { FfmpegRunner } from '../media/ffmpeg';
import { QC_THRESHOLDS, type QcThresholds } from './thresholds';

export interface TimeSpan {
  startMs: number;
  durationMs: number;
}
export interface QcMeasured {
  durationMs: number;
  hasAudio: boolean;
  black: TimeSpan[];
  silences: TimeSpan[];
  /** null: no audio, or ffmpeg reported no usable value (silent input prints -inf). */
  integratedLufs: number | null;
}

const BASE = ['-nostdin', '-hide_banner', '-nostats', '-loglevel', 'info'] as const;

export const blackArgs = (input: string, t: QcThresholds = QC_THRESHOLDS): string[] => [
  ...BASE, '-i', input, '-vf', `blackdetect=d=${t.black.minSec}:pix_th=${t.black.pixelBlack}`, '-an', '-f', 'null', '-',
];
export const silenceArgs = (input: string, t: QcThresholds = QC_THRESHOLDS): string[] => [
  ...BASE, '-i', input, '-af', `silencedetect=n=${t.silence.noiseDb}dB:d=${t.silence.minSec}`, '-vn', '-f', 'null', '-',
];
export const loudnessArgs = (input: string): string[] => [...BASE, '-i', input, '-af', 'ebur128', '-vn', '-f', 'null', '-'];

const ms = (sec: string): number => Math.round(parseFloat(sec) * 1000);

export function parseBlack(log: string): TimeSpan[] {
  const out: TimeSpan[] = [];
  for (const m of log.matchAll(/black_start:(-?[\d.]+)\s+black_end:(-?[\d.]+)\s+black_duration:(-?[\d.]+)/g)) {
    out.push({ startMs: Math.max(0, ms(m[1]!)), durationMs: ms(m[3]!) });
  }
  return out;
}

/** `totalMs` closes a silence still open at the end of the clip (whether ffmpeg prints a final end line is UNVERIFIED). */
export function parseSilence(log: string, totalMs: number): TimeSpan[] {
  const out: TimeSpan[] = [];
  let open: number | null = null;
  for (const line of log.split('\n')) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (s) {
      open = Math.max(0, ms(s[1]!));
      continue;
    }
    const e = /silence_end:\s*(-?[\d.]+)\s*\|\s*silence_duration:\s*(-?[\d.]+)/.exec(line);
    if (e) {
      const dur = ms(e[2]!);
      out.push({ startMs: open ?? Math.max(0, ms(e[1]!) - dur), durationMs: dur });
      open = null;
    }
  }
  if (open !== null && totalMs > open) out.push({ startMs: open, durationMs: totalMs - open });
  return out;
}

/** Integrated loudness from the final `Summary:` block of ebur128 (the per-frame lines also carry `I:`, so they are ignored). */
export function parseLoudness(log: string): number | null {
  const at = log.lastIndexOf('Summary:');
  if (at === -1) return null;
  const m = /I:\s*(-?\d+(?:\.\d+)?)\s*LUFS/.exec(log.slice(at));
  return m ? parseFloat(m[1]!) : null;
}

const sec = (msv: number): string => (msv / 1000).toFixed(1);

export function evaluateQc(m: QcMeasured, shot: { duration_sec: number }, t: QcThresholds = QC_THRESHOLDS): QcFinding[] {
  const f: QcFinding[] = [];
  for (const b of m.black) {
    if (b.durationMs >= t.black.minSec * 1000) {
      f.push({ check: 'black_frames', severity: 'error', message: `Black for ${sec(b.durationMs)} s at ${sec(b.startMs)} s`, atMs: b.startMs, durationMs: b.durationMs, value: b.durationMs / 1000 });
    }
  }
  const want = shot.duration_sec * 1000;
  if (Math.abs(m.durationMs - want) > t.durationToleranceSec * 1000) {
    f.push({ check: 'duration_mismatch', severity: 'error', message: `Length ${sec(m.durationMs)} s, the shot wants ${sec(want)} s`, atMs: null, durationMs: m.durationMs, value: m.durationMs / 1000 });
  }
  if (m.hasAudio) {
    if (m.integratedLufs !== null && Math.abs(m.integratedLufs - t.loudness.targetLufs) > t.loudness.toleranceLu) {
      f.push({ check: 'loudness_off', severity: 'warn', message: `Loudness ${m.integratedLufs.toFixed(1)} LUFS, aim for ${t.loudness.targetLufs} ± ${t.loudness.toleranceLu}`, atMs: null, durationMs: null, value: m.integratedLufs });
    }
    for (const s of m.silences) {
      if (s.durationMs >= t.silence.minSec * 1000) {
        f.push({ check: 'silence_gap', severity: 'warn', message: `Silent for ${sec(s.durationMs)} s at ${sec(s.startMs)} s`, atMs: s.startMs, durationMs: s.durationMs, value: s.durationMs / 1000 });
      }
    }
  }
  return f;
}

/** Probes the clip and runs the filters (black always; silence and loudness only with an audio stream). */
export async function measureQc(
  deps: { runner: Pick<FfmpegRunner, 'probe'>; process: ProcessRunner; ffmpegPath: string },
  a: { videoAbs: string; signal?: AbortSignal; thresholds?: QcThresholds },
): Promise<QcMeasured> {
  const opt = { ...(a.signal ? { signal: a.signal } : {}), timeoutMs: 300_000 };
  const log = async (args: string[]): Promise<string> => {
    const r = await deps.process.spawn(deps.ffmpegPath, args, opt);
    if (r.code !== 0) throw new Error(`ffmpeg check failed (exit ${r.code ?? r.signal}): ${r.stderr.trim().slice(-300)}`);
    return r.stderr;
  };
  const p = await deps.runner.probe(a.videoAbs, a.signal ? { signal: a.signal } : {});
  const durationMs = p.durationMs ?? 0;
  const t = a.thresholds ?? QC_THRESHOLDS;
  const black = parseBlack(await log(blackArgs(a.videoAbs, t)));
  let silences: TimeSpan[] = [];
  let integratedLufs: number | null = null;
  if (p.hasAudio) {
    silences = parseSilence(await log(silenceArgs(a.videoAbs, t)), durationMs);
    integratedLufs = parseLoudness(await log(loudnessArgs(a.videoAbs)));
  }
  return { durationMs, hasAudio: p.hasAudio, black, silences, integratedLufs };
}
