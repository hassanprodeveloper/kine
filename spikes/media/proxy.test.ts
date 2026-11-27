import { test } from 'node:test';
import assert from 'node:assert/strict';
import { proxyArgs, proxyTarget, parseProgress } from './proxy.ts';

const base = { fps: '24/1', hasAudio: true };

test('1080p landscape -> 1280x720, 3M h264_videotoolbox, AAC 128k stereo, faststart', () => {
  const a = proxyArgs({ ...base, width: 1920, height: 1080 }, 'h264_videotoolbox', 'in.mov', 'out.tmp.mp4');
  assert.deepEqual(proxyTarget(1920, 1080), { width: 1280, height: 720 });
  assert.ok(a.join(' ').includes('-vf scale=1280:720'));
  assert.ok(a.join(' ').includes('-c:v h264_videotoolbox -b:v 3M'));
  assert.ok(a.join(' ').includes('-c:a aac -b:a 128k -ac 2'));
  assert.ok(a.join(' ').includes('-movflags +faststart'));
  assert.ok(a.join(' ').includes('-r 24/1'));
  assert.equal(a[0], '-nostdin');
  assert.equal(a.at(-1), 'out.tmp.mp4');
});

test('720p source -> long edge 960', () => {
  assert.deepEqual(proxyTarget(1280, 720), { width: 960, height: 540 });
});

test('portrait 1080x1920 -> 720x1280; portrait 720x1280 -> 540x960', () => {
  assert.deepEqual(proxyTarget(1080, 1920), { width: 720, height: 1280 });
  assert.deepEqual(proxyTarget(720, 1280), { width: 540, height: 960 });
});

test('never upscales and keeps even dims', () => {
  assert.deepEqual(proxyTarget(640, 360), { width: 640, height: 360 });
  const t = proxyTarget(1921, 1081);
  assert.equal(t.width % 2, 0);
  assert.equal(t.height % 2, 0);
});

test('h264_mf uses same settings with mf encoder', () => {
  const a = proxyArgs({ ...base, width: 1920, height: 1080 }, 'h264_mf', 'in.mov', 'o.mp4').join(' ');
  assert.ok(a.includes('-c:v h264_mf -b:v 3M'));
});

test('libvpx-vp9 args per Q-S-r17, webm, opus audio', () => {
  const a = proxyArgs({ ...base, width: 1920, height: 1080 }, 'libvpx-vp9', 'in.mov', 'o.webm').join(' ');
  assert.ok(a.includes('-c:v libvpx-vp9 -b:v 3M -deadline realtime -cpu-used 8 -row-mt 1'));
  assert.ok(a.includes('-c:a libopus') || a.includes('-c:a opus'));
  assert.ok(!a.includes('faststart'));
});

test('no audio -> -an', () => {
  const a = proxyArgs({ fps: '30/1', width: 1920, height: 1080, hasAudio: false }, 'h264_videotoolbox', 'i', 'o');
  assert.ok(a.includes('-an'));
  assert.ok(!a.includes('aac'));
});

test('parseProgress reads key=value blocks', () => {
  const p = parseProgress('frame=10\nout_time_us=2000000\nspeed=1.5x\nprogress=continue\n');
  assert.equal(p.out_time_us, '2000000');
  assert.equal(p.progress, 'continue');
});
