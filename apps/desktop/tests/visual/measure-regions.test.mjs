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
import {
  DS_DIR,
  LIVE_MASKS,
  PART_SELECTORS,
  REGIONS_DIR,
  REGION_CLASSES,
  REF_DIR,
  EXTRA_REGION_CLASSES,
  S6_REGION_CLASSES,
  S6_SCREENS,
  SCREENS,
  bodyLines,
  classifyFramed,
  formatLiveMasks,
  formatRegions,
  formatView,
  isOff,
  matchCounts,
  measure,
  measureLive,
  openReference,
  partsFor,
  readRegions,
  regionClassesFor,
  visiblePart,
} from './measure-regions.mjs';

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

test('ds/kine requests route to files that exist (tokens, bundle, both fonts)', () => {
  assert.ok(DS_DIR.endsWith(path.join('reference', 'ds', 'kine')));
  for (const f of ['tokens.css', 'components/bundle.css', 'fonts/Inter-latin-variable.woff2', 'fonts/JetBrainsMono-latin-variable.woff2'])
    assert.ok(fs.existsSync(path.join(DS_DIR, f)), `${f} exists under ${DS_DIR}`);
});

test('an unstyled reference page fails instead of writing boxes', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-ds-'));
  fs.copyFileSync(path.join(DS_DIR, 'tokens.css'), path.join(empty, 'tokens.css'));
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

const MASKED = ['canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved', 'home-a-history', 'home-a-empty', 'providers-list', 'providers-empty', 'providers-add-dialog', 'skills-list-editor'];

test('masks files exist for exactly the ten screens with a .k-tab and match the reference (S2-T10b, S6-T03)', async () => {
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

// ---- S2-T10c: live node boxes (PLAN.final §3 "Live node regions") ----

const LIVE_PORT = Number(process.env['FIXTURE_PORT'] ?? 5180) + 1;
let liveServer;
async function startLive() {
  if (liveServer) return;
  const cwd = process.cwd();
  process.chdir(DESKTOP);
  liveServer = await createServer({ configFile: path.join(DESKTOP, 'vite.fixtures.config.ts'), logLevel: 'error', server: { port: LIVE_PORT, strictPort: true } });
  process.chdir(cwd);
  await liveServer.listen();
}
after(async () => {
  await liveServer?.close();
});

const live = (screen, prepare) => measureLive(screen, { port: LIVE_PORT, browser, prepare });
const parse = (line) => {
  const [name, ...r] = line.split(' ');
  return { name, nums: r.slice(0, 6).map(Number), flag: r[6] };
};

test('live boxes equal getBoundingClientRect of the same selector and index, dx dy = live - reference origin', async () => {
  await startLive();
  const screen = 'canvas-full-pipeline';
  const { lines, errors } = await live(screen);
  assert.deepEqual(errors, []);
  const refs = new Map(readRegions(screen).map((r) => [r.name, r]));
  const [vw, vh] = SCREENS[screen];
  const page = await browser.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  await page.goto(`http://localhost:${LIVE_PORT}/?fixture=${screen}&source=live`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.k-node--script');
  const rects = await page.evaluate(() =>
    Object.fromEntries(
      ['k-node--script', 'k-node--scenes', 'k-node--shots'].map((c) => [
        c,
        [...document.querySelectorAll(`.${c}`)].map((el) => {
          const r = el.getBoundingClientRect();
          return [r.x, r.y, r.width, r.height];
        }),
      ]),
    ),
  );
  await page.close();
  let checked = 0;
  for (const l of lines.filter((x) => x.startsWith('k-node--') && !x.includes('not-rendered'))) {
    const { name, nums } = parse(l);
    const [cls, i] = name.split('.');
    const want = rects[cls][Number(i)];
    nums.slice(0, 4).forEach((v, k) => assert.ok(Math.abs(v - want[k]) <= 1, `${name}: ${nums} vs ${want}`));
    const ref = refs.get(name).box;
    assert.equal(nums[4], nums[0] - ref[0], `${name} dx`);
    assert.equal(nums[5], nums[1] - ref[1], `${name} dy`);
    checked++;
  }
  assert.ok(checked >= 5, 'script, scenes and three shots have live boxes');
  assert.ok(!lines.some((l) => l.startsWith('k-detail') || l.startsWith('k-inspector')), 'regions outside the viewport get no line');
});

test('a selector with no live element is written not-rendered and exits clean', async () => {
  await startLive();
  const { lines, errors, notRendered } = await live('canvas-full-pipeline');
  assert.deepEqual(errors, []);
  for (const n of ['k-node--idea.0', 'k-node--film.0', 'k-node--editor.0', 'k-node--planned.0']) {
    assert.ok(lines.includes(`${n} not-rendered`), n);
    assert.ok(notRendered.includes(n), n);
  }
});

test('a viewport scale other than 1 is an error', async () => {
  await startLive();
  const { errors } = await live('canvas-full-pipeline', (page) =>
    page.evaluate(() => {
      document.querySelector('.react-flow__viewport').style.transform = 'translate(220px, 305px) scale(0.5)';
    }),
  );
  assert.ok(errors.some((e) => /viewport scale/.test(e)), errors.join('; '));
});

test('a live count that differs from the reference count is an error', async () => {
  await startLive();
  const { errors } = await live('canvas-full-pipeline', (page) => page.evaluate(() => document.querySelector('.k-node--shots').remove()));
  assert.ok(errors.some((e) => /k-node--shots/.test(e)), errors.join('; '));
});

test('count matching: zero is not rendered, a mismatch errors, the spec-sheet exception is canvas-node-spec only', () => {
  assert.deepEqual(matchCounts('canvas-full-pipeline', 'k-node--idea', 1, 0), { measure: 0 });
  assert.equal(matchCounts('canvas-full-pipeline', 'k-node--shots', 3, 3).measure, 3);
  assert.ok(matchCounts('canvas-full-pipeline', 'k-node--shots', 3, 2).error);
  assert.equal(matchCounts('canvas-node-spec', 'k-node--sheet', 13, 6).measure, 6);
  assert.equal(matchCounts('canvas-node-spec', 'k-node--sheet', 13, 6).error, undefined);
  assert.ok(matchCounts('canvas-node-spec', 'k-node--sheet', 13, 14).error);
  assert.ok(matchCounts('canvas-full-pipeline', 'k-node--sheet', 13, 6).error);
  assert.ok(matchCounts('scene-review', 'k-node--sheet', 13, 6).error);
});

test('off screen: box outside the screenshot, the pane or over an over-pane element', () => {
  const size = [1440, 900];
  const pane = [0, 44, 1440, 832];
  assert.equal(isOff([100, 100, 200, 200], size, pane, []), false);
  assert.equal(isOff([1400, 100, 200, 200], size, pane, []), true, 'outside the screenshot');
  assert.equal(isOff([100, 10, 200, 200], size, pane, []), true, 'outside the pane');
  assert.equal(isOff([100, 100, 200, 200], size, pane, [[250, 250, 50, 50]]), true, 'under an overlay');
  assert.equal(isOff([100, 100, 200, 200], size, pane, [[300, 100, 50, 50]]), false, 'touching is not intersecting');
});

test('a panned viewport writes the flag off for the node that left the pane', async () => {
  await startLive();
  const { lines, off } = await live('canvas-full-pipeline', (page) =>
    page.evaluate(() => {
      document.querySelector('.react-flow__viewport').style.transform = 'translate(-2000px, 305px) scale(1)';
    }),
  );
  assert.ok(off.includes('k-node--script.0'), off.join(', '));
  assert.equal(parse(lines.find((l) => l.startsWith('k-node--script.0 '))).flag, 'off');
});

// regions.sh -l on synthetic images, no app.
function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-live-'));
  const base = (x, y) => [(x * 7 + y * 3) % 256, (x * 5 + y * 11) % 256, (x + y * 13) % 256, 255];
  const W = 300;
  const H = 200;
  const actImg = (dx, dy, extra = () => null) => png(W, H, (x, y) => extra(x, y) ?? base(x - dx, y - dy));
  const write = (n, img) => fs.writeFileSync(path.join(dir, n), PNG.sync.write(img));
  write('ref.png', png(W, H, base));
  const run = (tag, args) => {
    let out = '';
    let code = 0;
    try {
      out = execFileSync('bash', [path.join(HERE, 'regions.sh'), path.join(dir, 'ref.png'), path.join(dir, 'act.png'), tag, ...args], { cwd: dir, stdio: 'pipe' }).toString();
    } catch (e) {
      out = e.stdout.toString();
      code = e.status;
    }
    return { out, code };
  };
  const crop = (tag, n, side) => PNG.sync.read(fs.readFileSync(path.join(dir, 'out/visual', `${tag}-${n}.${side}.png`)));
  return { dir, write, actImg, run, crop };
}

test('regions.sh -l: translated live image gives 0 % at the live box and more than 2 % at the reference box', () => {
  const t = setup();
  t.write('act.png', t.actImg(30, 20));
  fs.writeFileSync(path.join(t.dir, 'l.txt'), 'r 50 40 60 50 30 20\n');
  const at = t.run('live', ['-l', path.join(t.dir, 'l.txt'), 'r 20 20 60 50']);
  assert.equal(at.code, 0, at.out);
  assert.match(at.out, /mismatch 0\.00%/);
  const ref = t.run('ref', ['r 20 20 60 50']);
  assert.equal(ref.code, 1, ref.out);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: a content mask moves with the region and changes the diff only inside the shifted box', () => {
  const t = setup();
  // A patch at reference page (30..39, 30..39) is drawn at (60..69, 50..59) in the live image.
  const patch = (x, y) => (x >= 60 && x < 70 && y >= 50 && y < 60 ? [255, 255, 255, 255] : null);
  t.write('act.png', t.actImg(30, 20, patch));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'r 50 40 60 50 30 20\n');
  t.run('plain', ['-l', l, 'r 20 20 60 50']);
  t.run('masked', ['-l', l, 'r 20 20 60 50 28,28,14,14']);
  const plain = mismatches(path.join(t.dir, 'out/visual/plain-r.diff.png'));
  const masked = mismatches(path.join(t.dir, 'out/visual/masked-r.diff.png'));
  const inBox = (k) => {
    const [x, y] = k.split(',').map(Number);
    return x >= 8 && x < 22 && y >= 8 && y < 22;
  };
  assert.ok([...plain].some(inBox), 'the patch is seen without the mask');
  assert.equal(masked.size, 0, 'the shifted mask covers it and nothing else differs');
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: a tab-strip mask crossing a moved region masks the same pixels in both crops', () => {
  const t = setup();
  t.write('act.png', t.actImg(30, 20));
  fs.writeFileSync(path.join(t.dir, 'l.txt'), 'r 120 25 60 50 30 20\n');
  fs.writeFileSync(path.join(t.dir, 'm.txt'), 'tabstrip 100 10 40 20\n');
  const res = t.run('tab', ['-m', path.join(t.dir, 'm.txt'), '-l', path.join(t.dir, 'l.txt'), 'r 90 5 60 50']);
  assert.equal(res.code, 0, res.out);
  const isMask = (img, x, y) => [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)].join() === '255,0,255,255';
  const a = t.crop('tab', 'r', 'ref');
  const b = t.crop('tab', 'r', 'act');
  for (const [x, y] of [
    [15, 2],
    [30, 10],
  ]) {
    assert.ok(isMask(a, x, y), `ref crop masked at ${x},${y}`);
    assert.ok(isMask(b, x, y), `live crop masked at ${x},${y}`);
  }
  assert.ok(!isMask(a, 55, 40) && !isMask(b, 55, 40), 'elsewhere unmasked');
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: size mismatch, off screen, not rendered, no line, and runs without -l are unchanged', () => {
  const t = setup();
  t.write('act.png', t.actImg(0, 0));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'tall 50 40 60 52 30 20\noff 50 40 60 50 30 20 off\nnone not-rendered\n');
  const res = t.run('x', ['-l', l, 'tall 20 20 60 50', 'off 20 20 60 50', 'none 20 20 60 50', 'plain 20 20 60 50']);
  assert.equal(res.code, 1);
  assert.match(res.out, /x tall: size mismatch/);
  assert.match(res.out, /x off: off screen/);
  assert.match(res.out, /x none: not rendered\n/);
  assert.match(res.out, /x plain: mismatch 0\.00%/, 'a region without a line is cut at the reference box in both images');
  for (const n of ['tall', 'off', 'none']) assert.ok(!fs.existsSync(path.join(t.dir, 'out/visual', `x-${n}.ref.png`)), `${n} is not cropped`);
  // Without -l: same stdout as with an empty live file, and the crop is the plain crop.mjs one (region masks, then -m).
  fs.writeFileSync(l, '');
  fs.writeFileSync(path.join(t.dir, 'm.txt'), 'tabstrip 40 30 10 10\n');
  const args = ['-m', path.join(t.dir, 'm.txt')];
  const a = t.run('a', [...args, 'r 20 20 60 50 25,25,6,6']);
  const b = t.run('b', ['-l', l, ...args, 'r 20 20 60 50 25,25,6,6']);
  assert.equal(a.out.replace(/\ba-/g, 'T-').replace(/^a /, ''), b.out.replace(/\bb-/g, 'T-').replace(/^b /, ''));
  execFileSync('node', [CROP, path.join(t.dir, 'ref.png'), path.join(t.dir, 'direct.png'), '20', '20', '60', '50', '25,25,6,6', '40,30,10,10']);
  assert.deepEqual(fs.readFileSync(path.join(t.dir, 'out/visual/a-r.ref.png')), fs.readFileSync(path.join(t.dir, 'direct.png')));
  fs.rmSync(t.dir, { recursive: true, force: true });
});

// ---- S2-T10e: reference framing and partly shown nodes (PLAN.final §3 rule 7) ----

const VIEW_SCREENS_FIVE = ['canvas-full-pipeline', 'canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved'];
const readViewFile = (s) => fs.readFileSync(path.join(REGIONS_DIR, `${s}.view.txt`), 'utf8').trim().split('\n');
const overClasses = (s) => readViewFile(s).filter((l) => l.startsWith('over ')).map((l) => l.split(' ')[1]).sort();

test('view files exist for exactly the five canvas screens, are current with the reference, and hold the rule 7 values', async () => {
  for (const s of Object.keys(SCREENS)) {
    const file = path.join(REGIONS_DIR, `${s}.view.txt`);
    if (!VIEW_SCREENS_FIVE.includes(s)) {
      assert.ok(!fs.existsSync(file), `${s} has no view file`);
      continue;
    }
    const { view } = await measure(s, { browser, withMask: true });
    assert.equal(fs.readFileSync(file, 'utf8'), formatView(view), `${s}.view.txt is current with the reference`);
  }
  assert.deepEqual(readViewFile('canvas-full-pipeline'), ['view 60 80', 'pane 0 0 3528 1560']);
  assert.deepEqual(readViewFile('canvas-app-view').slice(0, 2), ['view -1604 -150', 'pane 240 44 880 828']);
  assert.deepEqual(overClasses('canvas-app-view'), ['k-ctoolbar', 'k-minimap', 'k-zoom']);
  for (const s of ['scene-review', 'scene-approved', 'scene-approve-confirm']) {
    assert.deepEqual(readViewFile(s).slice(0, 2), ['view -1100 60', 'pane 240 44 780 1568'], s);
  }
  assert.deepEqual(overClasses('scene-review'), ['k-minimap', 'k-zoom']);
  assert.deepEqual(overClasses('scene-approved'), ['k-minimap', 'k-zoom']);
  assert.deepEqual(overClasses('scene-approve-confirm'), ['k-dialog', 'k-minimap', 'k-zoom']);
  // A box that only shares the pane's right edge is no over-pane element (positive area, rule 7).
  assert.ok(!overClasses('canvas-app-view').includes('k-inspector'));
  for (const s of ['scene-review', 'scene-approved', 'scene-approve-confirm']) assert.ok(!overClasses(s).includes('k-detail'), s);
});

test('classifyFramed: full, partial, hidden, framing, the hidden w/h rule and the edge-sharing rule', () => {
  const size = [1440, 900];
  const P = [240, 44, 880, 828];
  const pane = P;
  const over = [[256, 744, 176, 112]];
  // Full, at its place.
  const full = classifyFramed([276, 276, 828, 320], [276, 276, 828, 320], size, P, over, pane, over);
  assert.equal(full.text, '276 276 828 320 0 0');
  assert.equal(full.framing, false);
  // Partial: the raw live box is clipped to the screenshot, V_live and V_ref are the visible parts.
  const part = classifyFramed([276, 0, 828, 214], [276, -106, 828, 320], size, P, over, pane, over);
  assert.equal(part.text, '276 0 828 214 0 0 vis 276 44 828 170 276 44 828 170');
  // Hidden at its place: no flag.
  const hid = classifyFramed([0, 0, 156, 340], [-204, -106, 360, 446], size, P, over, pane, over);
  assert.equal(hid.text, 'hidden 0 0 156 340 0 0');
  assert.equal(hid.hidden, true);
  // Hidden whose clipped w differs from the reference by 2 px: framing mismatch from the size alone (dx dy stay 0 0).
  const narrow = classifyFramed([0, 0, 156, 340], [-206, -106, 360, 446], size, P, over, pane, over);
  assert.equal(narrow.text, 'hidden 0 0 154 340 0 0 framing');
  assert.equal(narrow.framing, true);
  assert.equal(narrow.hidden, false);
  // Same for h.
  assert.equal(classifyFramed([0, 0, 156, 340], [-204, -106, 360, 448], size, P, over, pane, over).framing, true);
  // 1 px is within the tolerance on w and h of a hidden line.
  assert.equal(classifyFramed([0, 0, 156, 340], [-205, -106, 360, 446], size, P, over, pane, over).framing, false);
  // Hidden but a part of the live box lies in the live pane.
  assert.equal(classifyFramed([0, 0, 156, 340], [300, 100, 360, 446], size, P, over, pane, over).framing, true);
  // An empty clip(L) while R is not.
  assert.equal(classifyFramed([0, 0, 156, 340], [-900, -900, 100, 100], size, P, over, pane, over).framing, true);
  // An offset over 1 px on a full line, and exactly 1 px is allowed.
  assert.equal(classifyFramed([276, 276, 828, 320], [278, 276, 828, 320], size, P, over, pane, over).framing, true);
  assert.equal(classifyFramed([276, 276, 828, 320], [277, 276, 828, 320], size, P, over, pane, over).framing, false);
  // A reference box that only shares an edge with an over box stays full (no positive area).
  assert.equal(classifyFramed([276, 276, 828, 320], [276, 276, 828, 320], size, P, [[276, 596, 100, 50]], pane, []).text, '276 276 828 320 0 0');
});

// Sets the live node boxes to the reference's own sizes (the nodes are not final yet, S2-T11b and later), so the framing
// is what the test measures.
// The live Scenes node has no "58 more scenes" row (U31, rule 8), so it is as tall as the reference minus that part.
const refBox = (screen, name) => readRegions(screen).find((r) => r.name === name).box;
const SCENES_H = refBox('scene-review', 'k-node--scenes.0')[3] - refBox('scene-review', 'scenes-row.6')[3];
const matchSizes = (page) =>
  page.evaluate((scenesH) => {
    for (const el of document.querySelectorAll('.k-node--scenes')) el.style.height = `${scenesH}px`;
    for (const el of document.querySelectorAll('.k-node--shots')) el.style.height = '320px';
  }, SCENES_H);
// Node region lines only: the part lines of the current live Scenes node (not yet reworked) are measured by their own tests.
const nodeLines = (lines) => lines.filter((l) => l.startsWith('k-node--'));
const nodeNames = (names) => names.filter((n) => n.startsWith('k-node--'));
const panBy = (dx, dy, base) => async (page) => {
  await matchSizes(page);
  await page.evaluate(
    ([bx, by]) => {
      document.querySelector('.react-flow__viewport').style.transform = `translate(${bx}px, ${by}px) scale(1)`;
    },
    [base[0] + dx, base[1] + dy],
  );
};
const body = (line) => line.split(' ');

test('--live canvas-full-pipeline writes the lines of S2-T10c: every region full, dx dy 240 44, no overmask', async () => {
  await startLive();
  const { lines, errors } = await live('canvas-full-pipeline');
  assert.deepEqual(errors, []);
  for (const l of nodeLines(lines).filter((x) => !x.includes('not-rendered'))) {
    const t = body(l);
    assert.equal(t.length, 7, l);
    assert.deepEqual(t.slice(5), ['240', '44'], l);
  }
  assert.ok(!lines.some((l) => /overmask|hidden|vis/.test(l)));
  assert.ok(!nodeLines(lines).some((l) => /framing/.test(l)));
});

test('--live canvas-app-view: 0 0 on every node line, hidden Scenes, partial Shots S01 and S03, full S02, Film not rendered, overmasks', async () => {
  await startLive();
  const { lines, errors, framing, hidden, off } = await live('canvas-app-view', matchSizes);
  assert.deepEqual(errors, []);
  const get = (n) => lines.find((l) => l.startsWith(`${n} `));
  // The live Scenes node is 36 px shorter (no "58 more scenes" row): its clipped height is 304 against 340, and that is
  // no framing mismatch because the size check subtracts the not-rendered part (rule 8).
  assert.equal(get('k-node--scenes.0'), 'k-node--scenes.0 hidden 0 0 156 304 0 0');
  assert.ok(lines.includes('shrink k-node--scenes.0 36'), lines.join('\n'));
  assert.equal(get('k-node--shots.0'), 'k-node--shots.0 276 0 828 214 0 0 vis 276 44 828 170 276 44 828 170');
  assert.equal(get('k-node--shots.1'), 'k-node--shots.1 276 276 828 320 0 0');
  assert.equal(get('k-node--shots.2'), 'k-node--shots.2 276 658 828 242 0 0 vis 276 658 828 214 276 658 828 214');
  assert.equal(get('k-node--film.0'), 'k-node--film.0 not-rendered');
  for (const l of lines.filter((x) => /^k-node/.test(x) && !x.includes('not-rendered'))) {
    const t = body(l);
    const o = t[1] === 'hidden' ? 2 : 1;
    assert.deepEqual(t.slice(o + 4, o + 6), ['0', '0'], l);
  }
  assert.deepEqual(nodeNames(framing), []);
  assert.deepEqual(nodeNames(off), []);
  assert.deepEqual(nodeNames(hidden), ['k-node--scenes.0']);
  const masks = lines.filter((l) => l.startsWith('overmask '));
  for (const want of ['592 814 177 42', '980 818 124 38', '256 744 176 112']) assert.ok(masks.includes(`overmask ${want}`), want);
  assert.ok(!masks.some((m) => m.includes('1120 44')), 'k-inspector shares only the pane edge');
});

test('--live scene-review: 0 0 on every node line and a full Scenes line', async () => {
  await startLive();
  const { lines, errors, framing } = await live('scene-review', matchSizes);
  assert.deepEqual(errors, []);
  const scenes = lines.find((l) => l.startsWith('k-node--scenes.0 '));
  assert.equal(scenes, `k-node--scenes.0 300 104 360 ${SCENES_H} 0 0`);
  for (const l of lines.filter((x) => /^k-node/.test(x) && !x.includes('not-rendered'))) assert.deepEqual(body(l).slice(5, 7), ['0', '0'], l);
  // V_ref is the 240 px part left of the panel. V_live runs to 1440 until the seed opens the panel (S2-T11a): recorded, not a failure here.
  for (const n of [0, 1, 2]) assert.match(lines.find((l) => l.startsWith(`k-node--shots.${n} `)), / vis 780 \d+ \d+ 320 780 \d+ 240 320$/);
  assert.deepEqual(nodeNames(framing), []);
  assert.ok(!lines.some((l) => l.startsWith('overmask ') && l.includes('1020 44')), 'k-detail shares only the pane edge');
});

test('framing: a reference-hidden node that enters the pane is a framing mismatch', async () => {
  await startLive();
  // Scenes sits at flow x 1400; panning the layer to -1000 puts it at 400, inside the pane (240..1120).
  const { lines, framing, hidden } = await live('canvas-app-view', panBy(604, 0, [-1604, -150]));
  assert.ok(framing.includes('k-node--scenes.0'), lines.join('\n'));
  assert.ok(lines.find((l) => l.startsWith('k-node--scenes.0 ')).endsWith(' framing'));
  assert.ok(!hidden.includes('k-node--scenes.0'));
});

test('framing: a 2 px pan flags a full, a partial and a hidden line from the offset or the clipped size alone', async () => {
  await startLive();
  const { lines, framing } = await live('canvas-app-view', panBy(2, 2, [-1604, -150]));
  for (const n of ['k-node--shots.1', 'k-node--shots.2', 'k-node--scenes.0']) {
    assert.ok(framing.includes(n), `${n}: ${lines.join('\n')}`);
    assert.ok(lines.find((l) => l.startsWith(`${n} `)).endsWith(' framing'), n);
  }
  // A pan toward the clipped edge moves the hidden node only inside its clip: its box grows or shrinks by 2 px (w), so the
  // w/h rule of review 2 is what flags it, with dx dy still 0 0.
  const left = await live('canvas-app-view', panBy(-2, 0, [-1604, -150]));
  assert.equal(left.lines.find((l) => l.startsWith('k-node--scenes.0 ')), 'k-node--scenes.0 hidden 0 0 154 304 0 0 framing');
});

// regions.sh -l on a framed screen, synthetic images, no app.
test('regions.sh -l: a partial region is cut at V_ref and V_live and gives 0 % for an equal visible part', () => {
  const t = setup();
  t.write('act.png', t.actImg(30, 20));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'p 50 40 100 80 30 20 vis 80 60 60 50 50 40 60 50\n');
  const res = t.run('p', ['-l', l, 'p 20 20 100 80']);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /p p: mismatch 0\.00%/);
  assert.equal(t.crop('p', 'p', 'ref').width, 60);
  assert.equal(t.crop('p', 'p', 'act').height, 50);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: a V_live 2 px narrower than V_ref is a size mismatch, 1 px is not', () => {
  const t = setup();
  t.write('act.png', t.actImg(30, 20));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'n 50 40 100 80 30 20 vis 80 60 58 50 50 40 60 50\none 50 40 100 80 30 20 vis 80 60 59 50 50 40 60 50\n');
  const res = t.run('s', ['-l', l, 'n 20 20 100 80', 'one 20 20 100 80']);
  assert.equal(res.code, 1);
  assert.match(res.out, /s n: size mismatch/);
  assert.doesNotMatch(res.out, /s one: size mismatch/);
  assert.ok(!fs.existsSync(path.join(t.dir, 'out/visual/s-n.ref.png')), 'no crop on a size mismatch');
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: an overmask box drawn differently in the two images leaves a partial region at 0 %', () => {
  const t = setup();
  // The live image has a white box at page (90..109, 70..89), where the reference has the base pattern.
  const box = (x, y) => (x >= 90 && x < 110 && y >= 70 && y < 90 ? [255, 255, 255, 255] : null);
  t.write('act.png', t.actImg(30, 20, box));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'p 50 40 100 80 30 20 vis 80 60 60 50 50 40 60 50\n');
  const without = t.run('a', ['-l', l, 'p 20 20 100 80']);
  assert.equal(without.code, 1, 'the box differs without the overmask');
  fs.writeFileSync(l, 'p 50 40 100 80 30 20 vis 80 60 60 50 50 40 60 50\novermask 60 50 30 30\novermask 90 70 20 20\n');
  const withMask = t.run('b', ['-l', l, 'p 20 20 100 80']);
  assert.equal(withMask.code, 0, withMask.out);
  assert.match(withMask.out, /mismatch 0\.00%/);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: hidden prints hidden, framing prints framing mismatch and fails, neither crops', () => {
  const t = setup();
  t.write('act.png', t.actImg(0, 0));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'h hidden 0 0 60 50 0 0\nf hidden 0 0 60 50 3 0 framing\nq 50 40 60 50 3 0 framing\nz 50 40 100 80 0 0 vis 0 0 0 0 50 40 60 50 off\n');
  const res = t.run('x', ['-l', l, 'h 20 20 60 50', 'f 20 20 60 50', 'q 20 20 60 50', 'z 20 20 100 80']);
  assert.equal(res.code, 1);
  assert.match(res.out, /x h: hidden\n/);
  assert.doesNotMatch(res.out, /x h: .*%/);
  assert.match(res.out, /x f: framing mismatch/);
  assert.match(res.out, /x q: framing mismatch/);
  assert.match(res.out, /x z: off screen/);
  for (const n of ['h', 'f', 'q', 'z']) assert.ok(!fs.existsSync(path.join(t.dir, 'out/visual', `x-${n}.ref.png`)), `${n} is not cropped`);
  // A hidden line alone passes.
  const only = t.run('y', ['-l', l, 'h 20 20 60 50']);
  assert.equal(only.code, 0);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l with a file that does not exist exits 2, names the path and crops nothing', () => {
  const t = setup();
  t.write('act.png', t.actImg(0, 0));
  const missing = path.join(t.dir, 'nope.live.txt');
  let code = 0;
  let err = '';
  try {
    execFileSync('bash', [path.join(HERE, 'regions.sh'), path.join(t.dir, 'ref.png'), path.join(t.dir, 'act.png'), 'm', '-l', missing, 'r 20 20 60 50'], { cwd: t.dir, stdio: 'pipe' });
  } catch (e) {
    code = e.status;
    err = e.stderr.toString();
  }
  assert.equal(code, 2);
  assert.ok(err.includes(missing), err);
  assert.ok(!fs.existsSync(path.join(t.dir, 'out/visual/m-r.ref.png')));
  fs.rmSync(t.dir, { recursive: true, force: true });
});

// ---- S2-T10f: part regions and live-only masks (PLAN.final §3 rule 8, Build amendment 5) ----

const FIVE = ['canvas-full-pipeline', 'canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved'];
const THREE = ['scene-review', 'scene-approve-confirm', 'scene-approved'];
const partNames = (screen) => {
  const names = readRegions(screen).map((r) => r.name);
  return names.filter((n) => PART_SELECTORS[n.replace(/\.\d+$/, '')]);
};
const nameOf = (n) => n.replace(/\.\d+$/, '');

/** Reads the reference page of a screen through `fn` (runs in the browser). */
async function probe(screen, fn, arg) {
  const page = await openReference(screen, browser);
  try {
    return await page.evaluate(fn, arg);
  } finally {
    await page.close();
  }
}

test('part selectors: the fixed list per screen, and the regions files hold exactly the measured region and part lines', async () => {
  const SCENE_PARTS = ['scenes-head', 'scenes-row', 'scenes-foot', 'detail-head', 'detail-section', 'detail-foot', 'dialog-part'];
  assert.deepEqual(Object.keys(PART_SELECTORS), [...SCENE_PARTS, 'setup-row', 'step', 'model-row', 'section']);
  for (const s of Object.keys(SCREENS)) {
    const { regions, parts } = await measure(s, { browser, withMask: true });
    assert.equal(fs.readFileSync(path.join(REGIONS_DIR, `${s}.txt`), 'utf8'), formatRegions(regions, parts), `${s}.txt is current`);
    // Part lines come after every region line, and a screen without a part list gets none.
    const names = readRegions(s).map((r) => r.name);
    const firstPart = names.findIndex((n) => PART_SELECTORS[nameOf(n)]);
    if (firstPart >= 0) assert.ok(names.slice(firstPart).every((n) => PART_SELECTORS[nameOf(n)]), `${s}: parts last`);
    assert.ok(parts.every((p) => partsFor(s).includes(nameOf(p.name))), `${s}: only the screen's part selectors are written`);
  }
  for (const s of ['canvas-node-spec', 'home-a-history', 'home-a-empty', 'home-spec']) assert.deepEqual(partsFor(s), [], s);
  assert.deepEqual(partsFor('canvas-full-pipeline'), ['scenes-head', 'scenes-row', 'scenes-foot']);
  assert.deepEqual(partsFor('scene-review'), ['scenes-head', 'scenes-row', 'scenes-foot', 'detail-head', 'detail-section', 'detail-foot']);
  assert.deepEqual(partsFor('scene-approve-confirm'), SCENE_PARTS);
});

test('parts on the references: counts, scenes-row.6 "58 more scenes", detail-section.5 "Edit with Claude", detail-foot.0 "Approve scene", dialog-part.0 is the dialog title', async () => {
  for (const s of FIVE) {
    const counts = await probe(s, (sel) => Object.fromEntries(Object.entries(sel).map(([n, q]) => [n, document.querySelectorAll(q).length])), Object.fromEntries(Object.entries(PART_SELECTORS).map(([n, p]) => [n, p.sel])));
    assert.equal(counts['scenes-row'], 7, `${s}: seven scene rows`);
    assert.equal(counts['scenes-head'], 1, s);
    assert.equal(counts['scenes-foot'], 1, s);
    if (THREE.includes(s)) {
      assert.equal(counts['detail-head'], 1, s);
      assert.equal(counts['detail-section'], 6, `${s}: six panel sections`);
      assert.equal(counts['detail-foot'], 1, s);
    }
  }
  const txt = (screen, sel, i) => probe(screen, ([q, k]) => document.querySelectorAll(q)[k]?.textContent ?? null, [sel, i]);
  assert.match(await txt('scene-review', PART_SELECTORS['scenes-row'].sel, 6), /58 more scenes/);
  const overline = (screen) => probe(screen, (q) => document.querySelectorAll(q)[5].querySelector('.k-overline')?.textContent ?? null, PART_SELECTORS['detail-section'].sel);
  assert.equal(await overline('scene-review'), 'Edit with Claude');
  assert.equal(await overline('scene-approve-confirm'), 'Edit with Claude');
  assert.match(await txt('scene-review', PART_SELECTORS['detail-foot'].sel, 0), /Approve scene/);
  const dialog0 = await probe('scene-approve-confirm', (q) => document.querySelector(q)?.classList.contains('k-dialog__title') ?? false, PART_SELECTORS['dialog-part'].sel);
  assert.equal(dialog0, true);
  // The part names written for the three scene screens.
  for (const s of THREE) {
    const names = partNames(s);
    for (const n of ['scenes-head.0', 'detail-head.0', 'detail-foot.0', ...[0, 1, 2, 3, 4, 5, 6].map((i) => `scenes-row.${i}`), ...[0, 1, 2, 3, 4, 5].map((i) => `detail-section.${i}`)]) assert.ok(names.includes(n), `${s} ${n}`);
  }
  assert.ok(partNames('scene-approve-confirm').includes('dialog-part.0'));
  assert.ok(!partNames('scene-review').some((n) => n.startsWith('dialog-part')));
  // canvas-full-pipeline holds the whole Scenes node. canvas-app-view shows it clipped: the head and row 0 lie above the viewport (no line).
  assert.deepEqual(partNames('canvas-full-pipeline').map(nameOf).filter((n, i, a) => a.indexOf(n) === i), ['scenes-head', 'scenes-row', 'scenes-foot']);
  assert.ok(partNames('canvas-app-view').includes('scenes-row.6'));
});

/** Boxes of the elements the mask kinds select in the reference, from an independent query. */
const maskTexts = (screen) =>
  probe(screen, () => {
    const out = {};
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)].join(' ');
    };
    out.scenesFoot = [...document.querySelectorAll('.k-node--scenes > .k-node__foot > .k-node__sub')].map((e) => [box(e), e.textContent]);
    const shots = [...document.querySelectorAll('.k-node--shots')];
    out.shots = shots.map((n) => [...n.querySelectorAll(':scope > .k-node__head > .k-node__sub, :scope > .k-node__foot > .k-node__sub')].map((e) => [box(e), e.textContent]));
    const rows = [...document.querySelectorAll('.k-node--scenes .k-srow')];
    const sel = rows.findIndex((r) => r.classList.contains('k-srow--selected'));
    out.selected = sel < 0 ? null : [sel, box(rows[sel].querySelector('.k-srow__title'))];
    out.ghosts = [...document.querySelectorAll('.k-ghost')].map((e) => [box(e), e.textContent]);
    return out;
  });
const lm = (screen) => fs.readFileSync(path.join(REGIONS_DIR, `${screen}.livemasks.txt`), 'utf8').split('\n').filter(Boolean).map((l) => {
  const [region, kind, ...n] = l.split(' ');
  return { region, kind, box: n.join(' ') };
});

test('livemasks files are current with the reference and exist for exactly the five screens with a Scenes node', async () => {
  for (const s of Object.keys(SCREENS)) {
    const file = path.join(REGIONS_DIR, `${s}.livemasks.txt`);
    if (!FIVE.includes(s)) {
      assert.ok(!fs.existsSync(file), `${s} has no live masks file`);
      continue;
    }
    const { livemasks } = await measure(s, { browser, withMask: true });
    assert.equal(fs.readFileSync(file, 'utf8'), formatLiveMasks(livemasks), `${s}.livemasks.txt is current`);
    assert.ok(lm(s).every((m) => ['count', 'u29', 'u31'].includes(m.kind)), s);
  }
  assert.deepEqual(LIVE_MASKS.map((m) => m.kind), ['count', 'count', 'u29', 'u31']);
});

test('count masks: the Scenes footer and the S01 and S02 head and footer texts, on canvas-full-pipeline, the three scene screens and canvas-app-view', async () => {
  for (const s of FIVE) {
    const t = await maskTexts(s);
    const masks = lm(s).filter((m) => m.kind === 'count');
    const boxes = new Set(masks.map((m) => m.box));
    // Scenes footer "64 scenes · 1 of 64 all approved": a count line on scenes-foot.0 and k-node--scenes.0 wherever its box is drawn.
    const [fb, ft] = t.scenesFoot[0];
    assert.match(ft, /^64 scenes · 1 of 64 all approved$/, s);
    if (s === 'canvas-app-view') {
      // The Scenes node is left of the viewport there: the footer text is not drawn, so it is not masked.
      assert.ok(!masks.some((m) => m.region === 'scenes-foot.0'), s);
    } else {
      for (const r of ['scenes-foot.0', 'k-node--scenes.0']) assert.ok(masks.some((m) => m.region === r && m.box === fb), `${s} ${r}`);
    }
    // S01 and S02 head and footer texts; S03's "Splitting scene" and its footer are not counts and never masked.
    assert.match(t.shots[0].map((x) => x[1]).join('|'), /^\d+ shots · [\d:]+\|\d+ of \d+ approved$/, s);
    assert.match(t.shots[1].map((x) => x[1]).join('|'), /^\d+ shots · [\d:]+\|\d+ of \d+ approved$/, s);
    for (const [b] of t.shots[2]) assert.ok(!boxes.has(b), `${s}: S03 text ${b} is not masked`);
    // Every written count box is one of the independently measured boxes (clipped to the viewport on the way out).
    const [vw, vh] = SCREENS[s];
    const drawn = [fb, ...t.shots[0].map((x) => x[0]), ...t.shots[1].map((x) => x[0])].map((b) => b.split(' ').map(Number));
    for (const m of masks) {
      const b = m.box.split(' ').map(Number);
      assert.ok(drawn.some((d) => b[0] >= d[0] && b[1] >= d[1] && b[0] + b[2] <= d[0] + d[2] && b[1] + b[3] <= d[1] + d[3] && d[0] < vw && d[1] < vh), `${s}: ${m.region} ${m.box}`);
    }
  }
  const pipeline = lm('canvas-full-pipeline').filter((m) => m.kind === 'count');
  for (const r of ['k-node--shots.0', 'k-node--shots.1']) assert.ok(pipeline.filter((m) => m.region === r).length >= 2, `${r}: head and footer`);
  assert.ok(!pipeline.some((m) => m.region === 'k-node--shots.2'));
  // Where a Shots text is drawn on a scene screen or canvas-app-view, a node region holds it.
  for (const s of ['scene-review', 'scene-approve-confirm', 'scene-approved', 'canvas-app-view']) {
    const masks = lm(s).filter((m) => m.kind === 'count');
    assert.ok(masks.some((m) => m.region === 'k-node--shots.0') || s === 'canvas-app-view', s);
    assert.ok(masks.some((m) => m.region === 'k-node--shots.1'), s);
  }
  // No count line names an over-pane region or part (a text under the panel is not drawn).
  for (const s of THREE) assert.ok(!lm(s).some((m) => /^(k-detail|k-dialog|detail-|dialog-)/.test(m.region)), s);
});

test('u29 masks: the selected Scenes row title on the three scene screens, none on canvas-full-pipeline or canvas-app-view', async () => {
  for (const s of FIVE) {
    const t = await maskTexts(s);
    const u29 = lm(s).filter((m) => m.kind === 'u29');
    if (!THREE.includes(s)) {
      assert.equal(t.selected, null, `${s} draws no selected row`);
      assert.deepEqual(u29, [], s);
      continue;
    }
    const [row, box] = t.selected;
    assert.deepEqual(u29.map((m) => m.region).sort(), ['full', 'k-node--scenes.0', `scenes-row.${row}`].sort(), s);
    assert.ok(u29.every((m) => m.box === box), s);
  }
  assert.equal((await maskTexts('scene-review')).selected[0], 4);
  assert.equal((await maskTexts('scene-approve-confirm')).selected[0], 4);
  assert.equal((await maskTexts('scene-approved')).selected[0], 3);
});

test('u31 masks: the scenes ghost row where it is drawn; none on canvas-app-view (it lies below the viewport)', async () => {
  for (const s of FIVE) {
    const t = await maskTexts(s);
    const ghost = t.ghosts.find(([, text]) => / more scenes\./.test(text));
    assert.ok(ghost, `${s} draws the scenes ghost`);
    assert.equal(t.ghosts.length, 2, `${s} also draws the "more sheets" ghost, which is not masked`);
    const u31 = lm(s).filter((m) => m.kind === 'u31');
    if (s === 'canvas-app-view') {
      const [, y] = ghost[0].split(' ').map(Number);
      assert.ok(y >= SCREENS[s][1], 'the ghost row starts below the 900 px viewport');
      assert.deepEqual(u31, []);
      continue;
    }
    assert.equal(u31.length, 1, s);
    assert.equal(u31[0].region, 'full');
    // On a scene screen the part under the panel is cut away: the mask is the visible part of the ghost row.
    const g = ghost[0].split(' ').map(Number);
    const m = u31[0].box.split(' ').map(Number);
    assert.deepEqual(m.slice(0, 2), g.slice(0, 2), s);
    if (THREE.includes(s)) assert.ok(m[0] + m[2] <= 1020, `${s}: the mask stops at the panel`);
    else assert.deepEqual(m, g, s);
  }
});

test('visiblePart: an over box spanning the box height or width cuts it, a corner or a middle cut leaves it whole', () => {
  assert.deepEqual(visiblePart([780, 1250, 660, 44], [[1020, 44, 420, 1568]]), [780, 1250, 240, 44]);
  assert.equal(visiblePart([1408, 120, 32, 16], [[1020, 44, 420, 1568]]), null);
  assert.deepEqual(visiblePart([100, 100, 50, 50], [[0, 0, 300, 120]]), [100, 120, 50, 30]);
  assert.deepEqual(visiblePart([100, 100, 50, 50], [[120, 120, 100, 100]]), [100, 100, 50, 50], 'a corner overlap is not a cut');
  assert.deepEqual(visiblePart([100, 100, 50, 50], [[120, 0, 10, 300]]), [100, 100, 50, 50], 'a middle bar is not a cut');
  assert.deepEqual(visiblePart([100, 100, 50, 50], [[300, 300, 10, 10]]), [100, 100, 50, 50]);
});

test('count rule for parts: fewer live than reference elements gives the first N and not-rendered for the rest, more is an error', () => {
  assert.deepEqual(matchCounts('canvas-full-pipeline', 'scenes-row', 7, 6, true), { measure: 6 });
  assert.deepEqual(matchCounts('scene-review', 'detail-section', 6, 0, true), { measure: 0 });
  assert.equal(matchCounts('scene-review', 'detail-section', 6, 6, true).measure, 6);
  assert.ok(matchCounts('scene-review', 'scenes-row', 7, 8, true).error);
  // A region selector keeps rule 4: fewer live is an error off the spec sheet.
  assert.ok(matchCounts('scene-review', 'k-node--shots', 3, 2).error);
});

test('--live parts: the Scenes parts of the live node, not-rendered scenes-row.6, a shrink line, exit clean', async () => {
  await startLive();
  const { lines, errors, notRendered } = await live('canvas-full-pipeline');
  assert.deepEqual(errors, []);
  const names = lines.map((l) => l.split(' ')[0]);
  for (const n of ['scenes-head.0', 'scenes-row.0', 'scenes-row.5', 'scenes-foot.0']) assert.ok(names.includes(n), n);
  assert.ok(lines.includes('scenes-row.6 not-rendered'));
  assert.ok(notRendered.includes('scenes-row.6'));
  const rowBox = refBox('canvas-full-pipeline', 'scenes-row.6');
  assert.ok(lines.includes(`shrink k-node--scenes.0 ${rowBox[3]}`), lines.join('\n'));
  // The part lines follow the node lines in the reference file's order and never name a region of another screen.
  const order = readRegions('canvas-full-pipeline').map((r) => r.name);
  const seen = names.filter((n) => order.includes(n));
  assert.deepEqual(seen, order.filter((n) => seen.includes(n)));
});

test('--live parts: more live elements than the reference is an error', async () => {
  await startLive();
  const { errors } = await live('canvas-full-pipeline', (page) =>
    page.evaluate(() => {
      const row = document.querySelector('.k-node--scenes .k-srow');
      for (let i = 0; i < 3; i++) row.parentElement.appendChild(row.cloneNode(true));
    }),
  );
  assert.ok(errors.some((e) => /scenes-row: \d+ live elements, 7 in the reference/.test(e)), errors.join('; '));
});

test('--live parts: fewer live rows write not-rendered for the remaining indices and exit clean', async () => {
  await startLive();
  const { lines, errors } = await live('canvas-full-pipeline', (page) =>
    page.evaluate(() => {
      const rows = [...document.querySelectorAll('.k-node--scenes .k-srow')];
      rows.slice(3).forEach((r) => r.remove());
    }),
  );
  assert.deepEqual(errors, []);
  for (const n of [3, 4, 5, 6]) assert.ok(lines.includes(`scenes-row.${n} not-rendered`), `row ${n}`);
  for (const n of [0, 1, 2]) assert.ok(lines.some((l) => l.startsWith(`scenes-row.${n} `) && !l.includes('not-rendered')), `row ${n}`);
  const want = [3, 4, 5, 6].reduce((h, n) => h + refBox('canvas-full-pipeline', `scenes-row.${n}`)[3], 0);
  assert.ok(lines.includes(`shrink k-node--scenes.0 ${want}`), lines.join('\n'));
});

test('--live parts: a part of the panel or the dialog is measured outside the pane, with a live box and dx dy and no class', async () => {
  await startLive();
  // No panel in the page (a live seed may open it, S2-T11a): the region and every part are not rendered.
  const noPanel = async (page) => {
    await matchSizes(page);
    await page.evaluate(() => document.querySelectorAll('.k-detail').forEach((el) => el.remove()));
  };
  const { lines, errors } = await live('scene-review', noPanel);
  assert.deepEqual(errors, []);
  for (const n of ['k-detail.0', 'detail-head.0', 'detail-foot.0', 'detail-section.0', 'detail-section.5']) assert.ok(lines.includes(`${n} not-rendered`), n);
  // Inject a live panel whose heading is 22 px taller than the reference's: its parts get boxes and dx dy, never `off` or `framing`.
  const heading = refBox('scene-review', 'detail-head.0');
  const painted = await live('scene-review', async (page) => {
    await noPanel(page);
    await page.evaluate(
      ([x, y, w, h, extra]) => {
        const mk = (cls, top, height) => {
          const el = document.createElement('div');
          el.className = cls;
          Object.assign(el.style, { position: 'absolute', left: `${x}px`, top: `${top}px`, width: `${w}px`, height: `${height}px` });
          return el;
        };
        const panel = mk('k-detail', y, 1568);
        const head = document.createElement('div');
        head.className = 'k-inspector__head';
        head.style.height = `${h + extra}px`;
        panel.appendChild(head);
        const sec = document.createElement('div');
        sec.className = 'k-section';
        sec.style.height = '157px';
        panel.appendChild(sec);
        document.body.appendChild(panel);
      },
      [refBox('scene-review', 'k-detail.0')[0], 44, refBox('scene-review', 'k-detail.0')[2], heading[3], 22],
    );
  });
  const get = (n) => painted.lines.find((l) => l.startsWith(`${n} `));
  assert.ok(get('detail-head.0'), painted.lines.join('\n'));
  assert.ok(get('detail-section.0'));
  assert.ok(!/ off| framing| vis /.test(get('detail-section.0')), get('detail-section.0'));
  // The section sits 22 px lower than in the reference: dy is that offset, dx 0 (a wrapped heading moves what is below it).
  const sec = refBox('scene-review', 'detail-section.0');
  const t = get('detail-section.0').split(' ').map((v, i) => (i ? Number(v) : v));
  assert.equal(t[5], 0, 'dx');
  assert.equal(t[6], 22, 'dy is the 22 px the heading grew by');
  assert.equal(t[2] - sec[1], 22);
  assert.ok(painted.lines.includes('detail-section.1 not-rendered'));
  assert.ok(!painted.off.some((n) => /^(k-detail|detail-)/.test(n)));
  assert.ok(painted.lines.some((l) => l.startsWith('k-detail.0 ') && !l.includes('not-rendered')), 'the region k-detail.0 has a live box too');
});

// ---- img check (review of Build amendment 5, MINOR 8) ----

const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

test('--live exits with an error for an img in a measured region that is not complete, and not for a loaded one or one outside', async () => {
  await startLive();
  const addImg = (src, inside, decode) => (page) =>
    page.evaluate(
      async ([src, inside, decode]) => {
        const img = document.createElement('img');
        img.src = src;
        (inside ? document.querySelector('.k-node--script') : document.body).appendChild(img);
        if (decode) await img.decode();
      },
      [src, inside, decode],
    );
  const bad = await live('canvas-full-pipeline', addImg('data:image/png;base64,AAAA', true, false));
  assert.ok(bad.errors.some((e) => /img not loaded.*k-node--script/.test(e)), bad.errors.join('; '));
  const missing = await live('canvas-full-pipeline', addImg('http://localhost:1/none.png', true, false));
  assert.ok(missing.errors.some((e) => /img not loaded/.test(e)), missing.errors.join('; '));
  const good = await live('canvas-full-pipeline', addImg(GIF, true, true));
  assert.deepEqual(good.errors, []);
  const outside = await live('canvas-full-pipeline', addImg('data:image/png;base64,AAAA', false, false));
  assert.deepEqual(outside.errors, [], 'an img outside every measured region is not checked');
});

// ---- classifyFramed: a node in the pane under an over-pane box is partial (S2-T10e verifier follow-up) ----

test('classifyFramed: a node inside the pane that overlaps a minimap, toolbar, zoom pill or dialog box is partial, not full', () => {
  const read = (screen) => fs.readFileSync(path.join(REGIONS_DIR, `${screen}.view.txt`), 'utf8').trim().split('\n').map((l) => l.split(' '));
  const cases = [];
  for (const screen of ['canvas-app-view', 'scene-review', 'scene-approve-confirm']) {
    const rows = read(screen);
    const P = rows.find((r) => r[0] === 'pane').slice(1).map(Number);
    const over = rows.filter((r) => r[0] === 'over').map((r) => ({ cls: r[1], box: r.slice(2).map(Number) }));
    for (const o of over) cases.push({ screen, P, over, o });
  }
  assert.deepEqual([...new Set(cases.map((c) => c.o.cls))].sort(), ['k-ctoolbar', 'k-dialog', 'k-minimap', 'k-zoom']);
  for (const { screen, P, over, o } of cases) {
    const size = SCREENS[screen];
    const ov = o.box;
    // A node box fully inside the pane whose top-left corner lies inside the over box.
    const R = [Math.max(ov[0], P[0]) + 2, Math.max(ov[1], P[1]) + 2, 8, 8];
    assert.ok(R[0] + R[2] <= P[0] + P[2] && R[1] + R[3] <= P[1] + P[3], `${screen} ${o.cls}: R is inside the pane`);
    const out = classifyFramed(R, R, size, P, over.map((x) => x.box), P, over.map((x) => x.box));
    assert.match(out.text, / vis /, `${screen} ${o.cls}: ${out.text}`);
    assert.equal(out.framing, false);
    // The same box away from every over box is full.
    const clear = [P[0] + 1, P[1] + 1, 8, 8];
    if (!over.some((x) => x.box[0] < clear[0] + 8 && clear[0] < x.box[0] + x.box[2] && x.box[1] < clear[1] + 8 && clear[1] < x.box[1] + x.box[3]))
      assert.doesNotMatch(classifyFramed(clear, clear, size, P, over.map((x) => x.box), P, over.map((x) => x.box)).text, / vis /);
  }
});

test('classifyFramed: the hidden size check subtracts the heights of the not-rendered parts', () => {
  const size = [1440, 900];
  const P = [240, 44, 880, 828];
  const over = [[256, 744, 176, 112]];
  const R = [0, 0, 156, 340];
  const L = [-204, -106, 360, 410];
  const cut = classifyFramed(R, L, size, P, over, P, over, 36);
  assert.equal(cut.text, 'hidden 0 0 156 304 0 0');
  assert.equal(cut.hidden, true);
  assert.equal(cut.framing, false);
  // Without the subtraction the same box is a framing mismatch, and so is a height 2 px off the reduced reference.
  assert.equal(classifyFramed(R, L, size, P, over, P, over).framing, true);
  assert.equal(classifyFramed(R, [-204, -106, 360, 412], size, P, over, P, over, 36).framing, true);
  assert.equal(classifyFramed(R, [-204, -106, 360, 411], size, P, over, P, over, 36).framing, false);
});

test('classifyFramed: a part below a not-rendered part sits higher by its height and is not a framing mismatch (shiftY)', () => {
  const size = [1440, 1640];
  const P = [240, 44, 1200, 1596];
  const R = [300, 464, 360, 49];
  const high = [300, 428, 360, 49];
  const ok = classifyFramed(R, high, size, P, [], P, [], 0, 36);
  assert.equal(ok.framing, false);
  assert.equal(ok.text, '300 428 360 49 0 -36', 'the printed dy stays raw so regions.sh crops at the live box');
  // Without the shift, with a wrong shift (2 px off), and for a part that did not move, it is a framing mismatch.
  assert.equal(classifyFramed(R, high, size, P, [], P, []).framing, true);
  assert.equal(classifyFramed(R, high, size, P, [], P, [], 0, 34).framing, true);
  assert.equal(classifyFramed(R, R, size, P, [], P, [], 0, 36).framing, true);
});

test('--live parts: the footer below a not-rendered row is not a framing mismatch on a framed screen', async () => {
  await startLive();
  const { lines, framing, errors } = await live('scene-review', async (page) => {
    await page.evaluate(() => {
      [...document.querySelectorAll('.k-node--scenes .k-srow')].slice(6).forEach((r) => r.remove());
    });
  });
  assert.deepEqual(errors, []);
  assert.ok(lines.includes('scenes-row.6 not-rendered'), lines.join('\n'));
  const foot = lines.find((l) => l.startsWith('scenes-foot.0 '));
  assert.ok(foot && !foot.endsWith('framing') && / -36( |$)/.test(foot), foot);
  assert.ok(!framing.includes('scenes-foot.0'));
});

// ---- regions.sh: shrink, parts at the live box, -k ----

test('regions.sh -l: a region with a shrink line is size-checked against the reference height minus it, and cropped at the reference size', () => {
  const t = setup();
  t.write('act.png', t.actImg(30, 20));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'r 50 40 60 14 30 20\nshrink r 36\n');
  const res = t.run('sh', ['-l', l, 'r 20 20 60 50']);
  assert.equal(res.code, 0, res.out);
  assert.match(res.out, /sh r: mismatch 0\.00%/);
  // Without the shrink line the same live box is a size mismatch, and a wrong shrink (2 px off) is one too.
  fs.writeFileSync(l, 'r 50 40 60 14 30 20\n');
  assert.match(t.run('sh2', ['-l', l, 'r 20 20 60 50']).out, /size mismatch/);
  fs.writeFileSync(l, 'r 50 40 60 14 30 20\nshrink r 34\n');
  assert.match(t.run('sh3', ['-l', l, 'r 20 20 60 50']).out, /size mismatch/);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -l: a panel part below a heading 22 px taller live is cropped at its live box (0 % on a translated copy)', () => {
  const t = setup();
  t.write('act.png', t.actImg(0, 22));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'detail-section.1 20 42 60 50 0 22\n');
  const at = t.run('p', ['-l', l, 'detail-section.1 20 20 60 50']);
  assert.equal(at.code, 0, at.out);
  assert.match(at.out, /p detail-section\.1: mismatch 0\.00%/);
  assert.equal(t.run('q', ['detail-section.1 20 20 60 50']).code, 1, 'at the reference box the 22 px shift is a failure');
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -k: a live mask moves with the region, is not applied without -l or to another region, and a missing file exits 2', () => {
  const t = setup();
  // The patch is at reference page (30..39, 30..39) and drawn at (60..69, 50..59) in the live image.
  const patch = (x, y) => (x >= 60 && x < 70 && y >= 50 && y < 60 ? [255, 255, 255, 255] : null);
  t.write('act.png', t.actImg(30, 20, patch));
  const l = path.join(t.dir, 'l.txt');
  fs.writeFileSync(l, 'r 50 40 60 50 30 20\n');
  const k = path.join(t.dir, 'k.txt');
  fs.writeFileSync(k, 'r u29 28 28 14 14\nother count 0 0 300 200\n');
  const none = t.run('none', ['-l', l, 'r 20 20 60 50']);
  assert.equal(none.code, 1, 'the patch fails without a mask');
  const masked = t.run('masked', ['-l', l, '-k', k, 'r 20 20 60 50']);
  assert.equal(masked.code, 0, masked.out);
  assert.match(masked.out, /masked r: mismatch 0\.00%/);
  // A line for another region name does not apply.
  fs.writeFileSync(k, 'other count 28 28 14 14\n');
  assert.equal(t.run('other', ['-l', l, '-k', k, 'r 20 20 60 50']).code, 1);
  // Without -l the file is read for its existence only: the same pixels differ as in a run with no -k at all.
  fs.writeFileSync(k, 'r u29 28 28 14 14\n');
  const a = t.run('plain', ['r 20 20 60 50']);
  const b = t.run('static', ['-k', k, 'r 20 20 60 50']);
  assert.equal(a.code, b.code);
  assert.deepEqual([...mismatches(path.join(t.dir, 'out/visual/static-r.diff.png'))].sort(), [...mismatches(path.join(t.dir, 'out/visual/plain-r.diff.png'))].sort());
  // A missing file: exit 2, the path in the message, nothing cropped.
  const missing = path.join(t.dir, 'nope.livemasks.txt');
  let code = 0;
  let err = '';
  try {
    execFileSync('bash', [path.join(HERE, 'regions.sh'), path.join(t.dir, 'ref.png'), path.join(t.dir, 'act.png'), 'mk', '-k', missing, 'r 20 20 60 50'], { cwd: t.dir, stdio: 'pipe' });
  } catch (e) {
    code = e.status;
    err = e.stderr.toString();
  }
  assert.equal(code, 2);
  assert.ok(err.includes(missing), err);
  assert.ok(!fs.existsSync(path.join(t.dir, 'out/visual/mk-r.ref.png')));
  fs.rmSync(t.dir, { recursive: true, force: true });
});

test('regions.sh -k: a mask moves with a partial region', () => {
  const t = setup();
  const patch = (x, y) => (x >= 90 && x < 100 && y >= 70 && y < 80 ? [255, 255, 255, 255] : null);
  t.write('act.png', t.actImg(30, 20, patch));
  const l = path.join(t.dir, 'l.txt');
  // A partial line: V_ref 50 40 60 50 and V_live 80 60 60 50; the mask is in reference coordinates (60..69, 50..59 -> live 90..99, 70..79... shifted by 30 20).
  fs.writeFileSync(l, 'p 50 40 100 80 30 20 vis 80 60 60 50 50 40 60 50\n');
  const k = path.join(t.dir, 'k.txt');
  fs.writeFileSync(k, 'p count 60 50 10 10\n');
  assert.equal(t.run('np', ['-l', l, 'p 20 20 100 80']).code, 1);
  const withK = t.run('wp', ['-l', l, '-k', k, 'p 20 20 100 80']);
  assert.equal(withK.code, 0, withK.out);
  fs.rmSync(t.dir, { recursive: true, force: true });
});

// ---- S6-T03: the eleven variant-A setup, Providers and Skills screens (PLAN.final S6-T03, Build amendment 6) ----

const S6_SIZES = {
  'setup-a1-welcome': [1440, 900],
  'setup-a2-claude-code': [1440, 900],
  'setup-a3-providers': [1440, 1080],
  'setup-a4-storage': [1440, 900],
  'setup-a5-ready': [1440, 900],
  'setup-spec': [1480, 1500],
  'providers-list': [1440, 900],
  'providers-empty': [1440, 900],
  'providers-add-dialog': [1440, 900],
  'skills-list-editor': [1440, 900],
  'providers-skills-spec': [1480, 1780],
};
const TAB_SCREENS = ['providers-list', 'providers-empty', 'providers-add-dialog', 'skills-list-editor'];

test('S6 screens: the eleven SCREEN-MAP sizes, the extra region classes on them only, and the old screens unchanged', () => {
  assert.deepEqual([...S6_SCREENS].sort(), Object.keys(S6_SIZES).sort());
  for (const [s, size] of Object.entries(S6_SIZES)) assert.deepEqual(SCREENS[s], size, s);
  assert.equal(Object.keys(SCREENS).length, 9 + 11);
  assert.deepEqual(S6_REGION_CLASSES, ['k-steps', 'k-fact', 'k-sidebar', 'k-banner', 'k-statusbar', 'k-empty', 'k-progress']);
  for (const s of S6_SCREENS) assert.deepEqual(regionClassesFor(s), [...REGION_CLASSES, ...S6_REGION_CLASSES], s);
  // The extra list is applied to canvas-node-spec only (S2-T15); every other screen keeps the common selectors.
  assert.deepEqual(EXTRA_REGION_CLASSES, { 'canvas-node-spec': ['k-vcard--*'] });
  assert.deepEqual(regionClassesFor('canvas-node-spec'), [...REGION_CLASSES, 'k-vcard--*']);
  for (const s of Object.keys(SCREENS).filter((n) => !S6_SCREENS.includes(n) && n !== 'canvas-node-spec')) assert.deepEqual(regionClassesFor(s), REGION_CLASSES, s);
  assert.deepEqual(PART_SELECTORS['setup-row'].sel, '.k-setup');
  assert.deepEqual(PART_SELECTORS.step.sel, '.k-step');
  assert.deepEqual(PART_SELECTORS['model-row'].sel, '.k-model');
  assert.deepEqual(PART_SELECTORS.section.sel, '.k-inspector .k-section, .k-detail .k-section');
});

test('S6 screens: the regions files are current with the reference and hold only that screen\'s region classes and parts', async () => {
  for (const s of S6_SCREENS) {
    const { regions, parts } = await measure(s, { browser, withMask: true });
    assert.equal(fs.readFileSync(path.join(REGIONS_DIR, `${s}.txt`), 'utf8'), formatRegions(regions, parts), `${s}.txt is current`);
    assert.ok(regions.every((r) => regionClassesFor(s).includes(r.name.replace(/\.\d+$/, ''))), s);
    assert.ok(!fs.existsSync(path.join(REGIONS_DIR, `${s}.view.txt`)), `${s} has no view file`);
    assert.ok(!fs.existsSync(path.join(REGIONS_DIR, `${s}.livemasks.txt`)), `${s} has no live masks file`);
  }
});

test('S6 parts: a part is listed for a screen exactly where its selector matches elements, and counts equal the HTML (never typed)', async () => {
  for (const s of S6_SCREENS) {
    const html = fs.readFileSync(path.join(REF_DIR, `${s}.html`), 'utf8');
    const domCounts = await probe(s, (sels) => Object.fromEntries(Object.entries(sels).map(([n, q]) => [n, document.querySelectorAll(q).length])), Object.fromEntries(['setup-row', 'step', 'model-row', 'section'].map((n) => [n, PART_SELECTORS[n].sel])));
    for (const n of ['setup-row', 'step', 'model-row', 'section']) {
      assert.equal(partsFor(s).includes(n), domCounts[n] > 0, `${s}: ${n} listed iff it matches`);
      const written = readRegions(s).filter((r) => r.cls === n).length;
      assert.equal(written, domCounts[n], `${s}: ${n} lines equal DOM elements`);
    }
    // The class attribute count in the HTML source is the same number (a `k-setup--sel` element still carries `k-setup`).
    const inHtml = (cls) => [...html.matchAll(/class="([^"]*)"/g)].filter((m) => m[1].split(/\s+/).includes(cls)).length;
    assert.equal(readRegions(s).filter((r) => r.cls === 'setup-row').length, inHtml('k-setup'), `${s}: setup-row count`);
    assert.equal(readRegions(s).filter((r) => r.cls === 'step').length, inHtml('k-step'), `${s}: step count`);
    assert.equal(readRegions(s).filter((r) => r.cls === 'model-row').length, inHtml('k-model'), `${s}: model-row count`);
  }
  // The row's named check: setup-a3-providers has three `.k-setup` elements, so three setup-row parts.
  assert.equal(readRegions('setup-a3-providers').filter((r) => r.cls === 'setup-row').length, 3);
  assert.equal(readRegions('setup-a3-providers').filter((r) => r.cls === 'step').length, 4);
});

test('S6 regions: each extra region class is written once per element, and k-progress / k-fact / k-empty appear where the reference draws them', async () => {
  for (const s of S6_SCREENS) {
    const counts = await probe(s, (cls) => Object.fromEntries(cls.map((c) => [c, document.querySelectorAll(`.${c}`).length])), S6_REGION_CLASSES);
    for (const c of S6_REGION_CLASSES) {
      const written = readRegions(s).filter((r) => r.cls === c).length;
      assert.equal(written, counts[c], `${s}: ${c}`);
    }
  }
  assert.equal(readRegions('setup-a1-welcome').filter((r) => r.cls === 'k-fact').length, 3);
  assert.equal(readRegions('setup-a4-storage').filter((r) => r.cls === 'k-progress').length, 1);
  assert.equal(readRegions('providers-empty').filter((r) => r.cls === 'k-empty').length, 1);
});

test('S6 tab-strip masks: exactly the four screens that draw project tabs, each the union of the tabs after the first (the setup screens have none)', async () => {
  for (const s of S6_SCREENS) {
    const file = path.join(REGIONS_DIR, `${s}.masks.txt`);
    if (!TAB_SCREENS.includes(s)) {
      assert.ok(!fs.existsSync(file), `${s} has no tab strip`);
      continue;
    }
    const rects = await probe(s, () => [...document.querySelectorAll('.k-tab')].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
    assert.equal(rects.length, 3, `${s}: first tab plus two project tabs`);
    const rest = rects.slice(1);
    const x0 = Math.min(...rest.map((r) => r[0])), y0 = Math.min(...rest.map((r) => r[1]));
    const x1 = Math.max(...rest.map((r) => r[2])), y1 = Math.max(...rest.map((r) => r[3]));
    const want = [x0, y0, x1 - x0, y1 - y0].map(Math.round);
    const got = fs.readFileSync(file, 'utf8').trim().split(' ');
    assert.equal(got[0], 'tabstrip');
    got.slice(1).map(Number).forEach((v, i) => assert.ok(Math.abs(v - want[i]) <= 1, `${s}: ${got} vs ${want}`));
    assert.ok(Number(got[1]) >= rects[0][2] - 1, `${s}: the mask starts after the first tab`);
  }
});

// ---- S4-T22: canvas body ----

test('canvas body: a live image that is the reference translated by (dx, dy) gives 0 %; an overlay is masked by its bodymask; offsets must agree', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-body-'));
  const texture = (x, y) => {
    const v = (x * 7 + y * 13 + ((x * y) % 5) * 31) % 200;
    return [v, 255 - v, (v * 3) % 256, 255];
  };
  const [dx, dy] = [37, 21];
  fs.writeFileSync(path.join(dir, 'ref.png'), PNG.sync.write(png(200, 120, texture)));
  const live = (overlay) => png(300, 200, (x, y) => (overlay && x >= 90 && x < 130 && y >= 70 && y < 90 ? [255, 255, 255, 255] : texture(x - dx, y - dy)));
  fs.writeFileSync(path.join(dir, 'act.png'), PNG.sync.write(live(false)));
  fs.writeFileSync(path.join(dir, 'over.png'), PNG.sync.write(live(true)));
  const run = (tag, actFile, liveTxt) => {
    fs.writeFileSync(path.join(dir, `${tag}.live.txt`), liveTxt);
    let out = '', rc = 0;
    try {
      out = execFileSync('bash', [path.join(HERE, 'regions.sh'), path.join(dir, 'ref.png'), path.join(dir, actFile), tag, '-l', path.join(dir, `${tag}.live.txt`), 'body 0 0 0 0'], { cwd: dir, stdio: 'pipe' }).toString();
    } catch (e) {
      rc = e.status;
      out = e.stdout.toString();
    }
    return { out, rc };
  };
  const body = `body 10 10 150 90 ${dx} ${dy}\n`;
  const plain = run('t1', 'act.png', body);
  assert.equal(plain.rc, 0, plain.out);
  assert.match(plain.out, /mismatch 0\.00%/);
  assert.equal(mismatches(path.join(dir, 'out/visual/t1-body.diff.png')).size, 0);
  // Overlay at live (90..130, 70..90) lies inside the moved box (47..197, 31..121).
  const unmasked = run('t2', 'over.png', body);
  assert.ok(mismatches(path.join(dir, 'out/visual/t2-body.diff.png')).size > 0, 'the overlay shows without a bodymask');
  const masked = run('t3', 'over.png', `${body}bodymask 90 70 40 20\n`);
  assert.equal(masked.rc, 0, masked.out);
  assert.equal(mismatches(path.join(dir, 'out/visual/t3-body.diff.png')).size, 0);
  assert.equal(unmasked.rc, 1, unmasked.out);
  // Nodes that do not share one offset: bodyLines writes offset-mismatch and regions.sh fails with `offset mismatch`.
  const lines = ['a 0 0 10 10 10 10', 'b 0 0 10 10 12 10'];
  assert.deepEqual(bodyLines([200, 120], [0, 0, 100, 100], [], lines), ['body offset-mismatch']);
  const bad = run('t4', 'act.png', 'body offset-mismatch\n');
  assert.equal(bad.rc, 1);
  assert.match(bad.out, /offset mismatch/);
  // One shared offset: the box is the artboard ∩ the pane moved by -(dx, dy); an over element inside it gets a bodymask.
  assert.deepEqual(bodyLines([200, 120], [40, 30, 100, 100], [[60, 50, 20, 20], [500, 500, 5, 5]], ['a 0 0 10 10 10 10']), [
    'body 30 20 100 100 10 10',
    'bodymask 60 50 20 20',
  ]);
  fs.rmSync(dir, { recursive: true, force: true });
});
