// Fails if any env secret value, "Bearer ", data: URI, http(s) URL or e-mail survives in committed fixtures.
import { scanDir, fixturesDir } from './lib.ts';

const r = scanDir(fixturesDir());
if (r.problems.length) {
  for (const p of r.problems) console.error(p);
  process.exit(1);
}
console.log('clean');
console.log(`(${r.files} fixture file(s) scanned)`);
