// Usage: node tests/visual/crop.mjs <in.png> <out.png> <x> <y> <w> <h> [<mx>,<my>,<mw>,<mh>...]
// Crops a region so a partial screen (e.g. the shell alone) can be checked with the handoff's diff.mjs.
// Optional mask boxes are in page coordinates (as in regions/<screen>.icons.txt); the part of each mask inside the
// crop is filled with one flat colour, so the same mask on both crops compares equal there (PLAN.final §3, Q16).
import fs from 'node:fs';
import { PNG } from 'pngjs';

const MASK_RGBA = [255, 0, 255, 255];

const [input, out, x, y, w, h, ...masks] = process.argv.slice(2);
if (!input || !out || h === undefined) {
  console.error('usage: crop.mjs <in.png> <out.png> <x> <y> <w> <h> [<mx>,<my>,<mw>,<mh>...]');
  process.exit(2);
}
const src = PNG.sync.read(fs.readFileSync(input));
const dst = new PNG({ width: +w, height: +h });
PNG.bitblt(src, dst, +x, +y, +w, +h, 0, 0);
for (const m of masks) {
  const [mx, my, mw, mh] = m.split(',').map(Number);
  if ([mx, my, mw, mh].some((v) => !Number.isFinite(v))) {
    console.error(`bad mask box ${m}`);
    process.exit(2);
  }
  const x0 = Math.max(0, mx - +x);
  const y0 = Math.max(0, my - +y);
  const x1 = Math.min(+w, mx + mw - +x);
  const y1 = Math.min(+h, my + mh - +y);
  for (let py = y0; py < y1; py++) for (let px = x0; px < x1; px++) dst.data.set(MASK_RGBA, (py * +w + px) * 4);
}
fs.writeFileSync(out, PNG.sync.write(dst));
console.log('wrote', out);
