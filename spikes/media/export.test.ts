import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportArgs } from './export.ts';

const F = ['-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1'];

test('prores422: prores_ks profile 2, PCM s16le 48k, mov', () => {
  assert.deepEqual(exportArgs('prores422', 'darwin', 'in.mov', 'out.tmp.mov'),
    [...F, '-y', '-i', 'in.mov', '-c:v', 'prores_ks', '-profile:v', '2', '-c:a', 'pcm_s16le', '-ar', '48000', 'out.tmp.mov']);
});

test('prores422hq: profile 3', () => {
  assert.deepEqual(exportArgs('prores422hq', 'win32', 'in.mov', 'o.mov'),
    [...F, '-y', '-i', 'in.mov', '-c:v', 'prores_ks', '-profile:v', '3', '-c:a', 'pcm_s16le', '-ar', '48000', 'o.mov']);
});

test('hevc mac: hevc_videotoolbox, hvc1, ~20M, AAC 320k, faststart', () => {
  assert.deepEqual(exportArgs('hevc', 'darwin', 'in.mov', 'o.mp4'),
    [...F, '-y', '-i', 'in.mov', '-c:v', 'hevc_videotoolbox', '-b:v', '20M', '-tag:v', 'hvc1', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', 'o.mp4']);
});

test('hevc win: hevc_mf', () => {
  const a = exportArgs('hevc', 'win32', 'in.mov', 'o.mp4');
  assert.equal(a[a.indexOf('-c:v') + 1], 'hevc_mf');
  assert.ok(a.includes('hvc1'));
});
