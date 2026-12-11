// Live runtime check (E8-T01c): skipped unless KINE_TRANSCRIBE_MODEL_DIR names a downloaded model directory.
// It runs the real worker (onnxruntime-node) on tone.wav and logs the segments and the wall time. Needs ffmpeg for the decode.
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NodeProcessRunner } from '../host/node-process';
import { decodeAudio } from './audio';
import { createWorkerTranscriber } from './transcriber';

const modelDir = process.env['KINE_TRANSCRIBE_MODEL_DIR'] ?? '';
const works = (p: string) => spawnSync(p, ['-version']).status === 0;
const ffmpegPath = process.env['KINE_FFMPEG_DIR'] ? resolve(process.env['KINE_FFMPEG_DIR'], 'ffmpeg') : 'ffmpeg';
const ffprobePath = process.env['KINE_FFMPEG_DIR'] ? resolve(process.env['KINE_FFMPEG_DIR'], 'ffprobe') : 'ffprobe';

describe.skipIf(modelDir === '' || !works(ffmpegPath))('transcription runtime (live)', () => {
  it('transcribes tone.wav with the real worker', async () => {
    const tone = resolve(__dirname, '../../../../tooling/fake-provider/media/tone.wav');
    const samples = await decodeAudio({ process: new NodeProcessRunner(), ffmpegPath, ffprobePath }, tone, new AbortController().signal);
    // The worker is TypeScript source: vitest cannot hand it to worker_threads, so KINE_TRANSCRIBE_WORKER names a built worker.
    const workerPath = process.env['KINE_TRANSCRIBE_WORKER'] ?? resolve(__dirname, '../../../../apps/desktop/out/main/transcribe-worker.js');
    const t = createWorkerTranscriber({ modelDir, workerPath });
    const start = Date.now();
    const segments = await t.transcribe(samples!, 'auto', () => {}, new AbortController().signal);
    console.log(`transcribe live: ${Date.now() - start} ms`, JSON.stringify(segments));
    t.stop();
    expect(Array.isArray(segments)).toBe(true);
  }, 300_000);
});
