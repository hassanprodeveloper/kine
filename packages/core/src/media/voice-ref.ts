// Voice reference of a character look (PLAN 5.01; 05 §7: stored as WAV pcm_s16le 48 kHz; 06 §3.1 Seedance audio refs 2-30 s).
// ffmpeg converts any input to a temp WAV (capped at MAX+1 s so a long file is not decoded whole); the length is then read from
// the WAV header, so no audio ffprobe is needed.
import { readFileSync, rmSync } from 'node:fs';
import { kineError } from '../errors';
import type { FfmpegRunner } from './ffmpeg';

export const VOICE_MIN_SEC = 2;
export const VOICE_MAX_SEC = 15;
export const VOICE_INPUT_EXTENSIONS = ['wav', 'mp3', 'm4a'] as const;

export const voiceRefArgs = (input: string, output: string): string[] => [
  '-y', '-i', input, '-vn', '-t', String(VOICE_MAX_SEC + 1), '-c:a', 'pcm_s16le', '-ar', '48000', '-f', 'wav', output,
];

/** Seconds of audio in a PCM WAV: the `data` chunk size over the byte rate of `fmt `. */
export function wavDurationSec(wav: Buffer): number {
  if (wav.length < 12 || wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE') throw kineError('invalid_request', 'That file is not usable audio');
  let byteRate = 0;
  for (let i = 12; i + 8 <= wav.length; ) {
    const id = wav.toString('ascii', i, i + 4);
    const size = wav.readUInt32LE(i + 4);
    if (id === 'fmt ' && i + 20 <= wav.length) byteRate = wav.readUInt32LE(i + 16);
    if (id === 'data') {
      if (byteRate === 0) break;
      return Math.min(size, wav.length - i - 8) / byteRate;
    }
    i += 8 + size + (size % 2);
  }
  throw kineError('invalid_request', 'That file is not usable audio');
}

/** The refusal for a length outside 2-15 s, in plain words, or null. */
export const voiceLengthProblem = (sec: number): string | null =>
  sec < VOICE_MIN_SEC
    ? `That clip is ${Math.round(sec * 10) / 10} s, too short. Use ${VOICE_MIN_SEC} to ${VOICE_MAX_SEC} seconds of speech.`
    : sec > VOICE_MAX_SEC
      ? `That clip is longer than ${VOICE_MAX_SEC} seconds. Use ${VOICE_MIN_SEC} to ${VOICE_MAX_SEC} seconds of speech.`
      : null;

/** Converts `inputAbs` to the WAV at `tmpAbs` and returns its length; a refused length removes the temp file and throws. */
export async function convertVoiceRef(
  runner: Pick<FfmpegRunner, 'run'>,
  a: { inputAbs: string; tmpAbs: string; signal?: AbortSignal },
): Promise<{ durationSec: number }> {
  rmSync(a.tmpAbs, { force: true });
  try {
    try {
      await runner.run(voiceRefArgs(a.inputAbs, a.tmpAbs), a.signal ? { signal: a.signal } : {});
    } catch {
      throw kineError('invalid_request', 'That file could not be read as audio. Use a WAV, MP3 or M4A file.');
    }
    const durationSec = wavDurationSec(readFileSync(a.tmpAbs));
    const problem = voiceLengthProblem(durationSec);
    if (problem !== null) throw kineError('invalid_request', problem);
    return { durationSec };
  } catch (e) {
    rmSync(a.tmpAbs, { force: true });
    throw e;
  }
}
