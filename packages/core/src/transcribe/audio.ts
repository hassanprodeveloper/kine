// Audio decode for transcription (E8-T01c (2), A-E8-3): ffmpeg turns an asset's audio into 16 kHz mono float32 samples.
// The ProcessRunner port returns text, so ffmpeg writes the raw samples to a temp file that is read back and removed.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { kineError } from '../errors';
import type { ProcessRunner } from '../host/ports';

export const SAMPLE_RATE = 16_000; // research (1): Whisper input; upstream DEFAULT_TRANSCRIPTION_SAMPLE_RATE
export const MAX_AUDIO_SECONDS = 4 * 3600; // A-E8-3

export interface AudioDeps {
  process: ProcessRunner;
  ffmpegPath: string;
  ffprobePath: string;
  /** Directory for the temp sample file; default the OS temp directory. */
  tempDir?: string;
}

export const decodeArgs = (abs: string, out: string): string[] => ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', abs, '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', out];

/** `{hasAudio, seconds}` from ffprobe; no audio stream is not an error. */
async function probeAudio(deps: AudioDeps, abs: string, signal: AbortSignal): Promise<{ hasAudio: boolean; seconds: number }> {
  const r = await deps.process.spawn(deps.ffprobePath, ['-v', 'error', '-of', 'json', '-show_entries', 'format=duration:stream=codec_type', abs], { signal, timeoutMs: 30_000 });
  if (r.code !== 0) throw kineError('invalid_request', 'The audio could not be read');
  const j = JSON.parse(r.stdout) as { format?: { duration?: string }; streams?: { codec_type?: string }[] };
  return { hasAudio: (j.streams ?? []).some((s) => s.codec_type === 'audio'), seconds: Number(j.format?.duration ?? 0) || 0 };
}

/** Samples of the file's audio, or null when it has none. Throws "Audio longer than 4 hours" past A-E8-3's limit. */
export async function decodeAudio(deps: AudioDeps, abs: string, signal: AbortSignal): Promise<Float32Array | null> {
  const probe = await probeAudio(deps, abs, signal);
  if (!probe.hasAudio) return null;
  if (probe.seconds > MAX_AUDIO_SECONDS) throw kineError('invalid_request', 'Audio longer than 4 hours');
  const dir = mkdtempSync(join(deps.tempDir ?? tmpdir(), 'kine-asr-'));
  const out = join(dir, 'samples.f32');
  try {
    const r = await deps.process.spawn(deps.ffmpegPath, decodeArgs(abs, out), { signal });
    if (signal.aborted) throw kineError('invalid_request', 'Transcription cancelled');
    if (r.code !== 0) throw kineError('invalid_request', 'The audio could not be decoded');
    const bytes = readFileSync(out);
    // Copy to an aligned buffer: Buffer slices from the pool are not 4-byte aligned.
    const samples = new Float32Array(Math.floor(bytes.byteLength / 4));
    new Uint8Array(samples.buffer).set(bytes.subarray(0, samples.length * 4));
    return samples;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
