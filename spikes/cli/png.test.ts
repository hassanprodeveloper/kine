import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { crc32, encodePng } from './png.ts';
import { REVIEW_SCHEMA, REVIEW_TOOLS, FRAME_PATHS, SHEET_PATH, makeImages, readCalls, checkReads, validateReview, buildPrompt, JACKET } from './review.ts';

const grey = (x: number, y: number): [number, number, number] => [x * 10, y * 10, 128];

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);
});

test('encodePng: signature, IHDR fields, chunk CRCs, IEND', () => {
  const png = encodePng(8, 4, grey);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let off = 8; const types: string[] = []; let ihdr: Buffer | undefined; const idat: Buffer[] = [];
  while (off < png.length) {
    const len = png.readUInt32BE(off); const type = png.toString('ascii', off + 4, off + 8);
    const data = png.subarray(off + 8, off + 8 + len);
    assert.equal(png.readUInt32BE(off + 8 + len), crc32(png.subarray(off + 4, off + 8 + len)), `crc of ${type}`);
    types.push(type); if (type === 'IHDR') ihdr = data; if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  assert.deepEqual(types, ['IHDR', 'IDAT', 'IEND']);
  assert.equal(ihdr!.readUInt32BE(0), 8); assert.equal(ihdr!.readUInt32BE(4), 4);
  assert.deepEqual([...ihdr!.subarray(8)], [8, 2, 0, 0, 0]); // 8-bit, RGB, deflate, filter 0, no interlace
  const raw = inflateSync(Buffer.concat(idat));
  assert.equal(raw.length, 4 * (1 + 8 * 3));
  assert.equal(raw[0], 0); // filter None
  assert.deepEqual([...raw.subarray(1, 4)], [0, 0, 128]);
});

test('encodePng is deterministic and validates size', () => {
  assert.deepEqual(encodePng(5, 5, grey), encodePng(5, 5, grey));
  assert.throws(() => encodePng(0, 3, grey));
});

test('encodePng output decodes with sips (macOS only)', { skip: process.platform !== 'darwin' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'png-'));
  try {
    const f = join(dir, 't.png'); writeFileSync(f, encodePng(40, 24, grey));
    const out = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', f], { encoding: 'utf8' });
    assert.match(out, /pixelWidth: 40/); assert.match(out, /pixelHeight: 24/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// ------------------------------------------------------------ review helpers (S2.5)
test('image set: 4 frames + sheet at the 10-storage-media paths; frame 3 has a different jacket colour', () => {
  assert.deepEqual(FRAME_PATHS, ['f10', 'f35', 'f65', 'f90'].map((n) => `scenes/S001_test/SH01/keyframes/frames/${n}.png`));
  assert.equal(SHEET_PATH, 'sheets/characters/fox/default/sheet_v01.png');
  const imgs = makeImages();
  assert.deepEqual([...imgs.keys()].sort(), [...FRAME_PATHS, SHEET_PATH].sort());
  assert.deepEqual(makeImages().get(SHEET_PATH), imgs.get(SHEET_PATH)); // deterministic
  assert.notDeepEqual(imgs.get(FRAME_PATHS[0]), imgs.get(FRAME_PATHS[2]));
  assert.equal(JACKET.off.join() === JACKET.red.join(), false);
});

const ev = (file: string, name = 'Read') => ({ type: 'assistant', message: { content: [{ type: 'tool_use', name, input: { file_path: file } }] } });

test('readCalls/checkReads: matches project-relative paths against absolute Read paths', () => {
  const cwd = '/p/proj';
  const all = [...FRAME_PATHS, SHEET_PATH];
  const events = all.map((p) => ev(`${cwd}/${p}`));
  assert.deepEqual(checkReads(events, cwd, all), { ok: true, missing: [] });
  assert.deepEqual(readCalls([ev('/x/y.png', 'Glob'), ev('/p/proj/a.png')]), ['/p/proj/a.png']);
  const partial = checkReads(events.slice(0, 3), cwd, all);
  assert.equal(partial.ok, false); assert.equal(partial.missing.length, 2);
});

test('checkReads rejects out-of-cwd absolute paths and ../ escapes; resolves relative inputs against cwd', () => {
  const cwd = '/p/proj';
  const all = [...FRAME_PATHS, SHEET_PATH];
  assert.equal(checkReads(all.map((p) => ev(`/other/${p}`)), cwd, all).ok, false);
  assert.equal(checkReads(all.map((p) => ev(`/p/proj2/${p}`)), cwd, all).ok, false);
  assert.equal(checkReads(all.map((p) => ev(`${cwd}/../x/${p}`)), cwd, all).ok, false);
  assert.equal(checkReads(all.map((p) => ev(`../${p}`)), cwd, all).ok, false);
  assert.equal(checkReads(all.map((p) => ev(p)), cwd, all).ok, true);
  assert.equal(checkReads(all.map((p) => ev(`${cwd}/a/../${p}`)), cwd, all).ok, true);
});

test('validateReview accepts the 08 §7 shape and rejects bad enums / extra keys', () => {
  const good = { verdict: 'warn', issues: [{ type: 'outfit', severity: 'high', note: 'jacket blue', frame: 'f65' }, { type: 'other', severity: 'low', note: 'x' }] };
  assert.equal(validateReview(good).valid, true);
  assert.equal(validateReview({ verdict: 'maybe', issues: [] }).valid, false);
  assert.equal(validateReview({ verdict: 'pass', issues: [{ type: 'hair', severity: 'low', note: 'n' }] }).valid, false);
  assert.equal(validateReview({ verdict: 'pass', issues: [], extra: 1 }).valid, false);
  assert.equal(validateReview({ verdict: 'pass' }).valid, false);
});

test('schema/tools/prompt constants', () => {
  assert.equal(REVIEW_TOOLS, 'Read,Glob,Grep');
  assert.deepEqual((REVIEW_SCHEMA as any).required, ['verdict', 'issues']);
  const p = buildPrompt();
  for (const f of [...FRAME_PATHS, SHEET_PATH]) assert.ok(p.includes(f), f);
});
