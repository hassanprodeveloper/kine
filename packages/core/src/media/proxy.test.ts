import { describe, expect, it } from 'vitest';
import type { MediaProbe } from './ffmpeg';
import { proxyArgs, proxyEncoderFor, proxyScale, selectProxyEncoder } from './proxy';
import { posterArgs, posterSeekSec } from './poster';

const probe = (over: Partial<MediaProbe> = {}): MediaProbe => ({
  width: 1920, height: 1080, fps: 24, durationMs: 60000, vcodec: 'prores', hasAudio: true, container: 'mov,mp4,m4a,3gp,3g2,mj2', ...over,
});

describe('proxyScale (Q-1-16 / 10 §5)', () => {
  it('1080p source: long edge 1280 via the Q-1-16 filter', () => {
    expect(proxyScale(1920, 1080)).toBe('scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2');
  });
  it('<=720p source: long edge 960', () => {
    expect(proxyScale(1280, 720)).toBe('scale=w=960:h=960:force_original_aspect_ratio=decrease:force_divisible_by=2');
  });
  it('never upscales: source already within the cap keeps its size', () => {
    expect(proxyScale(640, 360)).toBeNull();
    expect(proxyScale(960, 540)).toBeNull();
  });
  it('odd dims inside the cap are rounded down to even', () => {
    expect(proxyScale(641, 361)).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2');
  });
  it('portrait uses the long edge', () => {
    expect(proxyScale(1080, 1920)).toBe('scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2');
  });
});

describe('proxyArgs golden arrays', () => {
  it('h264_videotoolbox, 1080p24 with audio', () => {
    expect(proxyArgs(probe(), 'h264_videotoolbox', '/in.mov', '/out.tmp.mp4')).toEqual([
      '-y', '-i', '/in.mov',
      '-vf', 'scale=w=1280:h=1280:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-r', '24',
      '-c:v', 'h264_videotoolbox', '-b:v', '3M',
      '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
      '-movflags', '+faststart',
      '/out.tmp.mp4',
    ]);
  });
  it('h264_mf, small source without audio and no scaling', () => {
    expect(proxyArgs(probe({ width: 640, height: 360, hasAudio: false, fps: 30 }), 'h264_mf', '/i.mp4', '/o.tmp.mp4')).toEqual([
      '-y', '-i', '/i.mp4', '-r', '30', '-c:v', 'h264_mf', '-b:v', '3M', '-an', '-movflags', '+faststart', '/o.tmp.mp4',
    ]);
  });
  it('omits -r when the source fps is unknown', () => {
    expect(proxyArgs(probe({ fps: null }), 'h264_mf', '/i', '/o')).not.toContain('-r');
  });
});

describe('encoder choice', () => {
  it('maps platform to its hardware H.264 encoder', () => {
    expect(proxyEncoderFor('darwin')).toBe('h264_videotoolbox');
    expect(proxyEncoderFor('win32')).toBe('h264_mf');
    expect(proxyEncoderFor('linux')).toBeNull();
  });
  it('null when the build lacks the encoder (DL-31: no proxy, play the original)', () => {
    expect(selectProxyEncoder('darwin', new Set(['aac']))).toBeNull();
    expect(selectProxyEncoder('darwin', new Set(['h264_videotoolbox']))).toBe('h264_videotoolbox');
  });
});

describe('posterArgs (Q-1-16)', () => {
  it('seeks 1.0 s when the clip is longer, else 0', () => {
    expect(posterSeekSec(2000)).toBe(1);
    expect(posterSeekSec(1000)).toBe(0);
    expect(posterSeekSec(null)).toBe(0);
  });
  it('golden array', () => {
    expect(posterArgs('/in.mp4', '/o.tmp.jpg', 1)).toEqual([
      '-y', '-ss', '1', '-i', '/in.mp4', '-frames:v', '1',
      '-vf', 'scale=w=640:h=640:force_original_aspect_ratio=decrease:force_divisible_by=2',
      '-q:v', '4', '-c:v', 'mjpeg', '/o.tmp.jpg',
    ]);
  });
});
