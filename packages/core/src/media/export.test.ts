import { describe, expect, it } from 'vitest';
import { canPassthrough, checkEncoders, encoderFor, exportArgs, exportClipName, type ExportFormat } from './export';
import type { FfmpegRunner, MediaProbe } from './ffmpeg';

const probe = (o: Partial<MediaProbe> = {}): MediaProbe => ({
  width: 1920, height: 1080, fps: 24, durationMs: 5000, vcodec: 'h264', acodec: 'aac', hasAudio: true,
  container: 'mov,mp4,m4a,3gp,3g2,mj2', ...o,
});

describe('exportClipName', () => {
  it('zero-pads 3/2/2 and picks the extension', () => {
    expect(exportClipName({ sceneOrder: 12, shotOrder: 3, takeOrder: 2 }, 'mov_prores_422')).toBe('S012_SH03_T02.mov');
    expect(exportClipName({ sceneOrder: 1, shotOrder: 1, takeOrder: 1 }, 'mp4_h265')).toBe('S001_SH01_T01.mp4');
  });
});

describe('encoderFor', () => {
  it('maps per platform, never software', () => {
    expect(encoderFor('mp4_h264', 'darwin')).toBe('h264_videotoolbox');
    expect(encoderFor('mp4_h265', 'win32')).toBe('hevc_mf');
    expect(encoderFor('mp4_h264', 'linux')).toBeNull();
    expect(encoderFor('mov_prores_422_hq', 'linux')).toBe('prores_ks');
  });
});

describe('exportArgs', () => {
  const none = probe({ vcodec: 'vp9', container: 'matroska,webm', acodec: 'opus' });
  it('H.264 mp4: encoder, scaled VBR, aac 320k', () => {
    const a = exportArgs('mp4_h264', none, 'in.mkv', 'out.mp4', 'darwin');
    expect(a).toEqual(expect.arrayContaining(['-c:v', 'h264_videotoolbox', '-b:v', '20000k', '-c:a', 'aac', '-b:a', '320k']));
    expect(a.slice(-1)).toEqual(['out.mp4']);
  });
  it('scales bitrate by pixel count', () => {
    const a = exportArgs('mp4_h264', probe({ ...none, width: 3840, height: 2160 }), 'i', 'o', 'win32');
    expect(a[a.indexOf('-b:v') + 1]).toBe('80000k');
    expect(a).toContain('h264_mf');
  });
  it('H.265 adds hvc1 tag', () => {
    const a = exportArgs('mp4_h265', none, 'i', 'o', 'darwin');
    expect(a).toEqual(expect.arrayContaining(['hevc_videotoolbox', '-tag:v', 'hvc1']));
  });
  it('ProRes 422 / HQ with PCM s16le 48k', () => {
    const a = exportArgs('mov_prores_422', none, 'i', 'o.mov', 'linux');
    expect(a).toEqual(expect.arrayContaining(['prores_ks', '-profile:v', '2', '-c:a', 'pcm_s16le', '-ar', '48000']));
    expect(exportArgs('mov_prores_422_hq', none, 'i', 'o.mov', 'linux')[exportArgs('mov_prores_422_hq', none, 'i', 'o.mov', 'linux').indexOf('-profile:v') + 1]).toBe('3');
  });
  it('no audio flags when the take has no audio', () => {
    expect(exportArgs('mp4_h264', { ...none, hasAudio: false }, 'i', 'o', 'darwin')).toContain('-an');
  });
  it('stream copies on passthrough', () => {
    const a = exportArgs('mp4_h264', probe(), 'i', 'o.mp4', 'linux');
    expect(a).toEqual(expect.arrayContaining(['-c', 'copy']));
    expect(a).not.toContain('h264_videotoolbox');
  });
  it('throws when the encoder is missing on this platform', () => {
    expect(() => exportArgs('mp4_h264', none, 'i', 'o', 'linux')).toThrow();
  });
});

describe('canPassthrough', () => {
  it('needs exact codec and container', () => {
    expect(canPassthrough('mp4_h264', probe())).toBe(true);
    expect(canPassthrough('mp4_h265', probe())).toBe(false);
    expect(canPassthrough('mp4_h265', probe({ vcodec: 'hevc' }))).toBe(true);
    expect(canPassthrough('mp4_h264', probe({ container: 'matroska,webm' }))).toBe(false);
    expect(canPassthrough('mp4_h264', probe({ acodec: 'opus' }))).toBe(false);
    expect(canPassthrough('mp4_h264', probe({ hasAudio: false, acodec: undefined }))).toBe(true);
  });
  it('never for ProRes (profile unknown from the probe)', () => {
    expect(canPassthrough('mov_prores_422', probe({ vcodec: 'prores', acodec: 'pcm_s16le' }))).toBe(false);
  });
});

describe('checkEncoders', () => {
  const stub = (failing: string[]) =>
    ({ run: async (args: string[]) => { if (failing.some((f) => args.includes(f))) throw new Error('nope'); } }) as unknown as FfmpegRunner;
  const by = (r: Awaited<ReturnType<typeof checkEncoders>>) => Object.fromEntries(r.map((x) => [x.format, x]));
  it('marks only the failing hardware encoder unavailable', async () => {
    const r = by(await checkEncoders(stub(['hevc_mf']), 'win32'));
    expect(r['mp4_h265']).toEqual({ format: 'mp4_h265', available: false, reason: 'encoder_unavailable' });
    expect(r['mp4_h264']?.available).toBe(true);
    expect(r['mov_prores_422']?.available).toBe(true);
    expect(r['mov_prores_422_hq']?.available).toBe(true);
  });
  it('linux: H.264/H.265 unavailable without running anything', async () => {
    const r = by(await checkEncoders(stub([]), 'linux'));
    expect((['mp4_h264', 'mp4_h265'] as ExportFormat[]).map((f) => r[f]?.available)).toEqual([false, false]);
    expect(r['mov_prores_422']?.available).toBe(true);
  });
});
