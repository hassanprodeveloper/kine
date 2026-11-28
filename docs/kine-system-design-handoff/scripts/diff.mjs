// Usage: node scripts/diff.mjs <reference.png> <actual.png> <diff.png> [maxMismatchPercent=2]
// Fails (exit 1) when more than maxMismatchPercent of pixels differ. Writes a red-highlight diff image.
import fs from 'fs'; import { PNG } from 'pngjs'; import pixelmatch from 'pixelmatch';
const [a, b, out, max = '2'] = process.argv.slice(2);
const A = PNG.sync.read(fs.readFileSync(a)), B = PNG.sync.read(fs.readFileSync(b));
if (A.width !== B.width || A.height !== B.height) { console.error(`SIZE MISMATCH ref ${A.width}x${A.height} vs actual ${B.width}x${B.height}`); process.exit(1); }
const D = new PNG({ width: A.width, height: A.height });
const n = pixelmatch(A.data, B.data, D.data, A.width, A.height, { threshold: 0.1 });
fs.writeFileSync(out, PNG.sync.write(D));
const pct = (n / (A.width * A.height)) * 100;
console.log(`mismatch ${pct.toFixed(2)}% (${n} px) -> ${out}`);
process.exit(pct > +max ? 1 : 0);
