import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRange, resolveContained, lookupAsset } from './range.mjs';

const SIZE = 1000;

test('no header -> full 200', () => {
  assert.deepEqual(parseRange(undefined, SIZE), { status: 200, start: 0, end: 999 });
  assert.deepEqual(parseRange(null, SIZE), { status: 200, start: 0, end: 999 });
});

test('bytes=0- -> 206 whole file', () => {
  assert.deepEqual(parseRange('bytes=0-', SIZE), { status: 206, start: 0, end: 999 });
});

test('mid range', () => {
  assert.deepEqual(parseRange('bytes=100-199', SIZE), { status: 206, start: 100, end: 199 });
});

test('open-ended from offset', () => {
  assert.deepEqual(parseRange('bytes=900-', SIZE), { status: 206, start: 900, end: 999 });
});

test('end beyond size is clipped', () => {
  assert.deepEqual(parseRange('bytes=900-5000', SIZE), { status: 206, start: 900, end: 999 });
});

test('suffix bytes=-500', () => {
  assert.deepEqual(parseRange('bytes=-500', SIZE), { status: 206, start: 500, end: 999 });
});

test('suffix larger than file -> whole file 206', () => {
  assert.deepEqual(parseRange('bytes=-5000', SIZE), { status: 206, start: 0, end: 999 });
});

test('unsatisfiable -> 416', () => {
  assert.equal(parseRange('bytes=1000-', SIZE).status, 416);
  assert.equal(parseRange('bytes=5000-6000', SIZE).status, 416);
  assert.equal(parseRange('bytes=-0', SIZE).status, 416);
  assert.equal(parseRange('bytes=0-', 0).status, 416);
});

test('malformed -> full 200', () => {
  for (const h of ['bytes=abc', 'bytes=', 'bytes=-', 'items=0-1', '0-10', 'bytes=10-5', 'bytes=0-1,5-9', 'bytes=-1-2', 'bytes=1.5-3']) {
    assert.deepEqual(parseRange(h, SIZE), { status: 200, start: 0, end: 999 }, h);
  }
});

test('resolveContained: inside, traversal, symlink escape, missing', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-contain-'));
  const root = path.join(base, 'project');
  fs.mkdirSync(path.join(root, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(root, 'assets', 'ok.txt'), 'ok');
  fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
  fs.symlinkSync(path.join('..', '..', 'outside.txt'), path.join(root, 'assets', 'link.txt'));
  fs.symlinkSync(path.join(root, 'assets', 'ok.txt'), path.join(root, 'assets', 'inner-link.txt'));

  const ok = resolveContained(root, 'assets/ok.txt');
  assert.equal(ok.ok, true);
  assert.equal(ok.path, fs.realpathSync(path.join(root, 'assets', 'ok.txt')));
  assert.equal(resolveContained(root, 'assets/inner-link.txt').ok, true);
  assert.deepEqual(resolveContained(root, '../outside.txt'), { ok: false, reason: 'outside' });
  assert.deepEqual(resolveContained(root, 'assets/link.txt'), { ok: false, reason: 'outside' });
  assert.deepEqual(resolveContained(root, path.join(base, 'outside.txt')), { ok: false, reason: 'outside' });
  assert.deepEqual(resolveContained(root, 'assets/nope.txt'), { ok: false, reason: 'missing' });
  // sibling dir sharing the root's name prefix must not count as inside
  fs.mkdirSync(path.join(base, 'project-evil'));
  fs.writeFileSync(path.join(base, 'project-evil', 'x.txt'), 'x');
  assert.deepEqual(resolveContained(root, '../project-evil/x.txt'), { ok: false, reason: 'outside' });
  fs.rmSync(base, { recursive: true, force: true });
});

test('lookupAsset: own keys only (constructor / __proto__ / toString are unknown)', () => {
  const asset = { rel: 'a.mp4', mime: 'video/mp4' };
  const projects = { spike: { root: '/r', assets: { video: asset } } };
  assert.deepEqual(lookupAsset(projects, 'spike', 'video'), { project: projects.spike, asset });
  for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'nope', '']) {
    assert.equal(lookupAsset(projects, id, 'video'), null, `project ${id}`);
    assert.equal(lookupAsset(projects, 'spike', id), null, `asset ${id}`);
  }
  assert.equal(lookupAsset(Object.create(null), 'x', 'y'), null);
});
