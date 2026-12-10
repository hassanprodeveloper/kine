import { describe, expect, it } from 'vitest';
import { editorRenderArgs, editorConcatArgs, editorSegmentArgs, concatListText } from './editor-export';
import type { MediaProbe } from './ffmpeg';

const T = 120_000;
const PROBE: MediaProbe = { width: 1920, height: 1080, fps: 24, durationMs: 4000, vcodec: 'h264', hasAudio: true, acodec: 'aac', container: 'mov,mp4,m4a,3gp,3g2,mj2' };
const seg = { elementId: 'e', assetId: 'a', startTicks: 0, inTicks: T / 2, durationTicks: T * 1.5 };
const size = { width: 1280, height: 720 };

describe('editorSegmentArgs', () => {
  it('trimmed: -ss / -t in seconds from ticks, before -i, scaled to the output size', () => {
    const a = editorSegmentArgs('mp4_h264', PROBE, seg, 24, size, '/in.mp4', '/out.mp4', 'darwin');
    expect(a.slice(0, 7)).toEqual(['-y', '-ss', '0.5', '-t', '1.5', '-i', '/in.mp4']);
    expect(a.join(' ')).toContain('scale=1280:720');
    expect(a).toContain('h264_videotoolbox');
    expect(a).toContain('-r');
    expect(a.at(-1)).toBe('/out.mp4');
    expect(a).not.toContain('copy');
  });
  it('bitrate follows the output size, not the source', () => {
    const a = editorSegmentArgs('mp4_h264', PROBE, seg, 24, size, '/in.mp4', '/o.mp4', 'darwin');
    expect(a[a.indexOf('-b:v') + 1]).toBe('8889k');
  });
  it('H.265 keeps -tag:v hvc1', () => {
    const a = editorSegmentArgs('mp4_h265', PROBE, seg, 24, size, '/i.mp4', '/o.mp4', 'darwin');
    expect(a).toContain('hvc1');
    expect(a).toContain('hevc_videotoolbox');
  });
  it('ProRes never passes through', () => {
    const a = editorSegmentArgs('mov_prores_422', PROBE, seg, 24, size, '/i.mov', '/o.mov', 'linux');
    expect(a).toContain('prores_ks');
    expect(a).not.toContain('copy');
  });
  it('an h264 source is still encoded (the cut is not on a keyframe)', () => {
    expect(editorSegmentArgs('mp4_h264', PROBE, seg, 24, { width: 1920, height: 1080 }, '/i.mp4', '/o.mp4', 'darwin')).not.toContain('copy');
  });
});

describe('concat', () => {
  it('list text quotes paths and escapes single quotes', () => {
    expect(concatListText(['/a/s 1.mp4', "/a/it's.mp4"])).toBe("file '/a/s 1.mp4'\nfile '/a/it'\\''s.mp4'\n");
  });
  it('mp4 gets faststart, mov does not; always stream copy', () => {
    expect(editorConcatArgs('/l.txt', '/o.mp4', 'mp4_h264')).toEqual(['-y', '-f', 'concat', '-safe', '0', '-i', '/l.txt', '-c', 'copy', '-movflags', '+faststart', '/o.mp4']);
    expect(editorConcatArgs('/l.txt', '/o.mov', 'mov_prores_422_hq')).toEqual(['-y', '-f', 'concat', '-safe', '0', '-i', '/l.txt', '-c', 'copy', '/o.mov']);
  });
});

describe('editorRenderArgs (A-E4-5)', () => {
  const a = editorRenderArgs('mp4_h264', { width: 1280, height: 720, fps: 24 }, '/t/audio.pcm', '/t/Film.mp4', 'darwin');
  it('reads rawvideo from stdin and the PCM file, keeps the spawn flags except -nostdin', () => {
    expect(a.join(' ')).toContain('-f rawvideo -pix_fmt rgba -s 1280x720 -r 24 -i pipe:0 -f s16le -ar 48000 -ac 2 -i /t/audio.pcm');
    expect(a).not.toContain('-nostdin');
    expect(a.join(' ')).toContain('-hide_banner -loglevel error -progress pipe:1');
  });
  it('uses the exportArgs encoder and audio settings, then -shortest and the output', () => {
    expect(a).toContain('h264_videotoolbox');
    expect(a[a.indexOf('-b:v') + 1]).toBe('8889k');
    expect(a.slice(a.indexOf('-c:a'), a.indexOf('-c:a') + 4)).toEqual(['-c:a', 'aac', '-b:a', '320k']);
    expect(a.at(-1)).toBe('/t/Film.mp4');
    expect(a).toContain('-shortest');
  });
  it('ProRes: mov with pcm audio', () => {
    const m = editorRenderArgs('mov_prores_422', { width: 640, height: 360, fps: 25 }, '/a.pcm', '/o.mov', 'linux');
    expect(m).toContain('prores_ks');
    expect(m).toContain('pcm_s16le');
    expect(m).not.toContain('-movflags');
  });
});
