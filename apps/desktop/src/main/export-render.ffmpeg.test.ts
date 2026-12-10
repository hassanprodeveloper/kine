// Contract test (E4-T03b): a real ffmpeg behind the real spawn sink encodes generated RGBA frames plus silence.
// Skipped without ffmpeg (resources/ffmpeg/<platform-arch> or PATH).
import { spawn, spawnSync } from 'node:child_process';
import { createWriteStream, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { createExportRenderSink, type SinkChild, type SinkWritable } from './export-render';

function find(name: 'ffmpeg' | 'ffprobe'): string | null {
  const bundled = path.resolve(import.meta.dirname, '../../../../resources/ffmpeg', `${process.platform}-${process.arch}`, name);
  if (existsSync(bundled)) return bundled;
  const r = spawnSync(name, ['-version'], { stdio: 'ignore' });
  return r.status === 0 ? name : null;
}
const ffmpeg = find('ffmpeg');
const ffprobe = find('ffprobe');

describe.skipIf(ffmpeg === null || ffprobe === null)('render sink with a real ffmpeg', () => {
  it('encodes 48 frames at 64x36, 24 fps, plus 2 s of silence', async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'kine-render-'));
    try {
      const [w, h, n] = [64, 36, 48];
      const audioAbs = path.join(dir, 'a.pcm');
      const outAbs = path.join(dir, 'o.mp4');
      const args = [
        '-y', '-hide_banner', '-nostdin',
        '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', audioAbs,
        '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', '24', '-i', 'pipe:0',
        '-map', '1:v', '-map', '0:a', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', outAbs,
      ];
      const calls: string[] = [];
      const sink = createExportRenderSink({
        callEngine: async (method) => {
          calls.push(method);
          if (method === 'export.renderTarget') {
            return { ffmpegPath: ffmpeg!, args, audioAbs, outAbs, width: w, height: h, fps: 24, durationFrames: n, sampleRate: 48000, channels: 2 };
          }
          return null;
        },
        spawn: (c, a, o) => spawn(c, a, o) as unknown as SinkChild,
        fs: { createWriteStream: (p) => createWriteStream(p) as unknown as SinkWritable, rm: (p) => rm(p, { force: true }) },
        now: Date.now,
      });
      await sink.open({ projectId: 'p', exportId: 'e' });
      await sink.writeAudio({ exportId: 'e', pcm: new ArrayBuffer(48000 * 2 * 4 * 2) });
      await sink.startVideo({ exportId: 'e' });
      for (let i = 0; i < n; i++) {
        const f = new Uint8Array(w * h * 4).fill(i * 5);
        await sink.writeFrame({ exportId: 'e', rgba: f.buffer });
      }
      await sink.finish({ exportId: 'e' });
      expect(calls.at(-1)).toBe('export.renderFinished');
      const probe = spawnSync(ffprobe!, ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', outAbs], { encoding: 'utf8' });
      expect(Number(probe.stdout.trim())).toBe(48);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
