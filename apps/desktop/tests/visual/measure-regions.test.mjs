// Run from apps/desktop: FIXTURE_PORT=5180 node --test tests/visual/measure-regions.test.mjs
// Starts its own fixture server on FIXTURE_PORT (default 5180) for the known-box check (PLAN.final S1-T04).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { REF_DIR, REGIONS_DIR, SCREENS, measure } from './measure-regions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DESKTOP = path.resolve(HERE, '../..');
const DIFF = path.resolve(DESKTOP, '../../docs/kine-system-design-handoff/scripts/diff.mjs');
const CROP = path.join(HERE, 'crop.mjs');

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

function png(w, h, paint) {
  const p = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set(paint(x, y), (y * w + x) * 4);
  return p;
}

/** Red pixels in a diff.mjs output (pixelmatch's mismatch colour). */
function mismatches(file) {
  const d = PNG.sync.read(fs.readFileSync(file));
  const set = new Set();
  for (let i = 0; i < d.width * d.height; i++) {
    const [r, g, b] = d.data.subarray(i * 4, i * 4 + 3);
    if (r === 255 && g === 0 && b === 0) set.add(`${i % d.width},${Math.floor(i / d.width)}`);
  }
  return set;
}

test('a mask changes the region diff only inside its box', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-mask-'));
  const grey = [40, 40, 40, 255];
  const white = [240, 240, 240, 255];
  // Two differing patches: one at page (30..39, 30..39), one at page (60..69, 60..69).
  const inPatch = (x, y) => (x >= 30 && x < 40 && y >= 30 && y < 40) || (x >= 60 && x < 70 && y >= 60 && y < 70);
  fs.writeFileSync(path.join(dir, 'ref.png'), PNG.sync.write(png(100, 100, () => grey)));
  fs.writeFileSync(path.join(dir, 'act.png'), PNG.sync.write(png(100, 100, (x, y) => (inPatch(x, y) ? white : grey))));
  const run = (tag, masks) => {
    for (const side of ['ref', 'act'])
      execFileSync('node', [CROP, path.join(dir, `${side}.png`), path.join(dir, `${tag}.${side}.png`), '20', '20', '60', '60', ...masks]);
    try {
      execFileSync('node', [DIFF, path.join(dir, `${tag}.ref.png`), path.join(dir, `${tag}.act.png`), path.join(dir, `${tag}.diff.png`), '2']);
    } catch {
      // diff.mjs exits 1 above 2 %; the pixels are what this test checks.
    }
    return mismatches(path.join(dir, `${tag}.diff.png`));
  };
  const plain = run('plain', []);
  // Mask box in page coordinates covering the first patch: page (28..41) -> crop (8..21).
  const masked = run('masked', ['28,28,14,14']);
  const inMask = (k) => {
    const [x, y] = k.split(',').map(Number);
    return x >= 8 && x < 22 && y >= 8 && y < 22;
  };
  assert.ok([...plain].some(inMask), 'unmasked diff sees the first patch');
  assert.ok(![...masked].some(inMask), 'masked diff has no mismatch inside the box');
  const outside = (s) => [...s].filter((k) => !inMask(k)).sort();
  assert.deepEqual(outside(masked), outside(plain), 'outside the box the diff is unchanged');
  assert.ok(outside(plain).length > 0, 'the second patch still differs');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('an unstyled reference page fails instead of writing boxes', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-ds-'));
  fs.copyFileSync(path.join(REF_DIR, 'ds/tokens.css'), path.join(empty, 'tokens.css'));
  // components/bundle.css is missing, so its stylesheet request 404s.
  await assert.rejects(measure('canvas-node-spec', { dsDir: empty, browser }), /stylesheet 404/);
  fs.rmSync(empty, { recursive: true, force: true });
});

test('known box: first k-node--sheet in canvas-node-spec matches the static fixture (±1 px)', async () => {
  const line = fs
    .readFileSync(path.join(REGIONS_DIR, 'canvas-node-spec.txt'), 'utf8')
    .split('\n')
    .find((l) => l.startsWith('k-node--sheet.0 '));
  assert.ok(line, 'regions/canvas-node-spec.txt has k-node--sheet.0');
  const written = line.split(' ').slice(1).map(Number);

  const measured = (await measure('canvas-node-spec', { browser })).find((r) => r.name === 'k-node--sheet.0');
  assert.deepEqual(measured.box, written, 'regions file is current with the reference');

  const port = Number(process.env['FIXTURE_PORT'] ?? 5180);
  const cwd = process.cwd();
  process.chdir(DESKTOP);
  const server = await createServer({ configFile: path.join(DESKTOP, 'vite.fixtures.config.ts'), logLevel: 'error', server: { port, strictPort: true } });
  process.chdir(cwd);
  await server.listen();
  try {
    const [w, h] = SCREENS['canvas-node-spec'];
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.goto(`http://localhost:${port}/?fixture=canvas-node-spec`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForSelector('.k-node--sheet');
    const box = await page.evaluate(() => {
      const r = document.querySelector('.k-node--sheet').getBoundingClientRect();
      return [r.x, r.y, r.width, r.height].map(Math.round);
    });
    await page.close();
    box.forEach((v, i) => assert.ok(Math.abs(v - written[i]) <= 1, `fixture box ${box} vs reference ${written}`));
  } finally {
    await server.close();
  }
});

const MASKED = ['canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved', 'home-a-history', 'home-a-empty'];

test('masks files exist for exactly the six screens with a .k-tab and match the reference (S2-T10b)', async () => {
  for (const s of Object.keys(SCREENS)) {
    const file = path.join(REGIONS_DIR, `${s}.masks.txt`);
    if (!MASKED.includes(s)) {
      assert.ok(!fs.existsSync(file), `${s} has no tab strip, so no masks file`);
      continue;
    }
    const written = fs.readFileSync(file, 'utf8');
    const { tabstrip } = await measure(s, { browser, withMask: true });
    assert.equal(written, `tabstrip ${tabstrip.join(' ')}\n`, `${s}.masks.txt is current with the reference`);
  }
});

test('tab-strip box: canvas-app-view 410 0 340 44, home-a-history 450 0 340 44 (±1 px)', () => {
  const read = (s) => fs.readFileSync(path.join(REGIONS_DIR, `${s}.masks.txt`), 'utf8').trim().split(' ');
  const near = (s, want) => {
    const [name, ...box] = read(s);
    assert.equal(name, 'tabstrip');
    box.map(Number).forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1, `${s}: ${box} vs ${want}`));
  };
  near('canvas-app-view', [410, 0, 340, 44]);
  near('home-a-history', [450, 0, 340, 44]);
});

test('regions.sh -m changes a crossing region only inside the box and leaves another region unchanged', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-regions-'));
  const grey = [40, 40, 40, 255];
  const white = [240, 240, 240, 255];
  // Patch A (30..39) lies inside the mask box, patch B (60..69) outside it, both in region "cross";
  // patch C (140..149) lies in region "apart", which the box does not touch.
  const patch = (x, y) =>
    (x >= 30 && x < 40 && y >= 30 && y < 40) || (x >= 60 && x < 70 && y >= 60 && y < 70) || (x >= 140 && x < 150 && y >= 40 && y < 50);
  fs.writeFileSync(path.join(dir, 'ref.png'), PNG.sync.write(png(200, 100, () => grey)));
  fs.writeFileSync(path.join(dir, 'act.png'), PNG.sync.write(png(200, 100, (x, y) => (patch(x, y) ? white : grey))));
  fs.writeFileSync(path.join(dir, 'm.masks.txt'), 'tabstrip 28 28 14 14\n');
  const regions = ['cross 20 20 60 60', 'apart 120 20 60 60'];
  const run = (tag, extra) => {
    try {
      execFileSync('bash', [path.join(HERE, 'regions.sh'), path.join(dir, 'ref.png'), path.join(dir, 'act.png'), tag, ...extra, ...regions], { cwd: dir, stdio: 'pipe' });
    } catch {
      // exit 1 above 2 %; the pixels are what this test checks.
    }
    const out = (n) => mismatches(path.join(dir, 'out/visual', `${tag}-${n}.diff.png`));
    return { cross: out('cross'), apart: out('apart') };
  };
  const plain = run('plain', []);
  const masked = run('masked', ['-m', path.join(dir, 'm.masks.txt')]);
  const inMask = (k) => {
    const [x, y] = k.split(',').map(Number);
    return x >= 8 && x < 22 && y >= 8 && y < 22;
  };
  assert.ok([...plain.cross].some(inMask), 'unmasked crossing region sees patch A');
  assert.ok(![...masked.cross].some(inMask), 'masked crossing region has no mismatch inside the box');
  const outside = (s) => [...s].filter((k) => !inMask(k)).sort();
  assert.deepEqual(outside(masked.cross), outside(plain.cross), 'outside the box the crossing region is unchanged');
  assert.ok(outside(plain.cross).length > 0, 'patch B still differs');
  assert.ok(plain.apart.size > 0, 'patch C differs in the other region');
  assert.deepEqual([...masked.apart].sort(), [...plain.apart].sort(), 'a region that does not cross the box is unchanged');
  fs.rmSync(dir, { recursive: true, force: true });
});
