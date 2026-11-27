import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bmpMeanAbsDiff, SEED_THRESHOLD, seedVerdict, classifySeedCreateError } from './compare.ts';

// Hand-built BMP: 14-byte file header + 40-byte BITMAPINFOHEADER + bottom-up BGR(A) rows.
function bmp(w: number, h: number, bpp: 24 | 32, px: number[][], topDown = false): Buffer {
  const stride = Math.ceil((bpp * w) / 32) * 4;
  const buf = Buffer.alloc(54 + stride * h);
  buf.write('BM', 0, 'ascii');
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(54, 10);
  buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18);
  buf.writeInt32LE(topDown ? -h : h, 22);
  buf.writeUInt16LE(1, 26);
  buf.writeUInt16LE(bpp, 28);
  buf.writeUInt32LE(0, 30);
  for (let y = 0; y < h; y++) {
    const row = topDown ? y : h - 1 - y;
    for (let x = 0; x < w; x++) {
      const [r, g, b] = px[y * w + x];
      const o = 54 + row * stride + x * (bpp / 8);
      buf[o] = b; buf[o + 1] = g; buf[o + 2] = r;
      if (bpp === 32) buf[o + 3] = 255;
    }
  }
  return buf;
}
const A = [[10, 20, 30], [40, 50, 60], [70, 80, 90]];

test('identical BMPs differ by 0', () => {
  assert.equal(bmpMeanAbsDiff(bmp(3, 1, 24, A), bmp(3, 1, 24, A)), 0);
});
test('known difference: one pixel, +9 on R only over 3 px * 3 channels = 1', () => {
  const B = [[19, 20, 30], [40, 50, 60], [70, 80, 90]];
  assert.equal(bmpMeanAbsDiff(bmp(3, 1, 24, A), bmp(3, 1, 24, B)), 1);
});
test('row padding (width 3, 24 bpp) and 2 rows, bottom-up vs top-down are the same image', () => {
  const P = [...A, [1, 2, 3], [4, 5, 6], [7, 8, 9]];
  assert.equal(bmpMeanAbsDiff(bmp(3, 2, 24, P), bmp(3, 2, 24, P, true)), 0);
});
test('32 bpp ignores alpha and matches 24 bpp content', () => {
  assert.equal(bmpMeanAbsDiff(bmp(3, 1, 32, A), bmp(3, 1, 24, A)), 0);
});
test('dimension mismatch throws', () => {
  assert.throws(() => bmpMeanAbsDiff(bmp(3, 1, 24, A), bmp(2, 1, 24, A.slice(0, 2))), /dimension/);
});
test('rejects non-BMP and unsupported depth', () => {
  assert.throws(() => bmpMeanAbsDiff(Buffer.from('nope'), Buffer.from('nope')), /BMP/);
  const b = bmp(3, 1, 24, A); b.writeUInt16LE(8, 28);
  assert.throws(() => bmpMeanAbsDiff(b, b), /bits per pixel/);
});

test('strongly different frames: black vs white = 255', () => {
  const black = Array(6).fill([0, 0, 0]); const white = Array(6).fill([255, 255, 255]);
  assert.equal(bmpMeanAbsDiff(bmp(3, 2, 24, black), bmp(3, 2, 24, white)), 255);
});
test('header checks: compression, truncation, bad offset, planes, DIB size', () => {
  const ok = () => bmp(3, 1, 24, A);
  const rle = ok(); rle.writeUInt32LE(1, 30);
  assert.throws(() => bmpMeanAbsDiff(rle, rle), /compression/);
  const bf = ok(); bf.writeUInt32LE(3, 30);
  assert.throws(() => bmpMeanAbsDiff(bf, bf), /compression/);
  const tr = ok().subarray(0, 60);
  assert.throws(() => bmpMeanAbsDiff(tr, tr), /truncated/);
  const off = ok(); off.writeUInt32LE(20, 10);
  assert.throws(() => bmpMeanAbsDiff(off, off), /offset/);
  const pl = ok(); pl.writeUInt16LE(2, 26);
  assert.throws(() => bmpMeanAbsDiff(pl, pl), /planes/);
  const dib = ok(); dib.writeUInt32LE(12, 14);
  assert.throws(() => bmpMeanAbsDiff(dib, dib), /header size/);
});

test('verdict true: identical last-frame hash, even without a diff', () => {
  assert.equal(seedVerdict({ frameHashEqual: true, meanAbsDiff: 50 }), true);
  assert.equal(seedVerdict({ frameHashEqual: true, meanAbsDiff: null }), true);
});
test('verdict true/false at the threshold (2/255 inclusive)', () => {
  assert.equal(SEED_THRESHOLD, 2);
  assert.equal(seedVerdict({ frameHashEqual: false, meanAbsDiff: 2 }), true);
  assert.equal(seedVerdict({ frameHashEqual: false, meanAbsDiff: 2.01 }), false);
});
test('verdict null (inconclusive) when no diff could be computed', () => {
  assert.equal(seedVerdict({ frameHashEqual: false, meanAbsDiff: null }), null);
});

test('create error: 4xx naming seed -> false', () => {
  const r = classifySeedCreateError({ httpStatus: 400, hasId: false, code: 'InvalidParameter', message: 'The parameter `seed` is not supported for this model' });
  assert.equal(r.verdict, false); assert.equal(r.class, 'rejected');
});
test('create error: 401/403/429/quota -> null', () => {
  for (const httpStatus of [401, 403, 429]) assert.equal(classifySeedCreateError({ httpStatus, hasId: false, code: 'x', message: 'seed' }).verdict, null);
  assert.equal(classifySeedCreateError({ httpStatus: 400, hasId: false, code: 'QuotaExceeded', message: 'quota exhausted' }).verdict, null);
});
test('create error: 4xx not naming seed -> null', () => {
  assert.equal(classifySeedCreateError({ httpStatus: 400, hasId: false, code: 'InvalidParameter', message: 'bad resolution' }).verdict, null);
});
test('create error: 5xx / 2xx without id -> unknown, null, billed-task warning', () => {
  for (const httpStatus of [500, 502, 200]) {
    const r = classifySeedCreateError({ httpStatus, hasId: false });
    assert.equal(r.class, 'unknown'); assert.equal(r.verdict, null); assert.match(r.reason, /billed task may exist/);
  }
});
