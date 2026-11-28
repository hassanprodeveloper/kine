// Usage: node tests/visual/crop.mjs <in.png> <out.png> <x> <y> <w> <h>
// Crops a region so a partial screen (e.g. the shell alone) can be checked with the handoff's diff.mjs.
import fs from 'node:fs';
import { PNG } from 'pngjs';

const [input, out, x, y, w, h] = process.argv.slice(2);
if (!input || !out || h === undefined) {
  console.error('usage: crop.mjs <in.png> <out.png> <x> <y> <w> <h>');
  process.exit(2);
}
const src = PNG.sync.read(fs.readFileSync(input));
const dst = new PNG({ width: +w, height: +h });
PNG.bitblt(src, dst, +x, +y, +w, +h, 0, 0);
fs.writeFileSync(out, PNG.sync.write(dst));
console.log('wrote', out);
