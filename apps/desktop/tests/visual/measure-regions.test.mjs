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
import { DS_DIR, REGIONS_DIR, SCREENS, classifyFramed, formatView, isOff, matchCounts, measure, measureLive, readRegions } from './measure-regions.mjs';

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
  for (const l of lines.filter((x) => !x.includes('not-rendered'))) {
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
const matchSizes = (page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll('.k-node--scenes')) el.style.height = '446px';
    for (const el of document.querySelectorAll('.k-node--shots')) el.style.height = '320px';
  });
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
  for (const l of lines.filter((x) => !x.includes('not-rendered'))) {
    const t = body(l);
    assert.equal(t.length, 7, l);
    assert.deepEqual(t.slice(5), ['240', '44'], l);
  }
  assert.ok(!lines.some((l) => /overmask|hidden|vis|framing/.test(l)));
});

test('--live canvas-app-view: 0 0 on every node line, hidden Scenes, partial Shots S01 and S03, full S02, Film not rendered, overmasks', async () => {
  await startLive();
  const { lines, errors, framing, hidden, off } = await live('canvas-app-view', matchSizes);
  assert.deepEqual(errors, []);
  const get = (n) => lines.find((l) => l.startsWith(`${n} `));
  assert.equal(get('k-node--scenes.0'), 'k-node--scenes.0 hidden 0 0 156 340 0 0');
  assert.equal(get('k-node--shots.0'), 'k-node--shots.0 276 0 828 214 0 0 vis 276 44 828 170 276 44 828 170');
  assert.equal(get('k-node--shots.1'), 'k-node--shots.1 276 276 828 320 0 0');
  assert.equal(get('k-node--shots.2'), 'k-node--shots.2 276 658 828 242 0 0 vis 276 658 828 214 276 658 828 214');
  assert.equal(get('k-node--film.0'), 'k-node--film.0 not-rendered');
  for (const l of lines.filter((x) => /^k-node/.test(x) && !x.includes('not-rendered'))) {
    const t = body(l);
    const o = t[1] === 'hidden' ? 2 : 1;
    assert.deepEqual(t.slice(o + 4, o + 6), ['0', '0'], l);
  }
  assert.deepEqual(framing, []);
  assert.deepEqual(off, []);
  assert.deepEqual(hidden, ['k-node--scenes.0']);
  const masks = lines.filter((l) => l.startsWith('overmask '));
  for (const want of ['592 814 177 42', '980 818 124 38', '256 744 176 112']) assert.ok(masks.includes(`overmask ${want}`), want);
  assert.ok(!masks.some((m) => m.includes('1120 44')), 'k-inspector shares only the pane edge');
});

test('--live scene-review: 0 0 on every node line and a full Scenes line', async () => {
  await startLive();
  const { lines, errors, framing } = await live('scene-review', matchSizes);
  assert.deepEqual(errors, []);
  const scenes = lines.find((l) => l.startsWith('k-node--scenes.0 '));
  assert.equal(scenes, 'k-node--scenes.0 300 104 360 446 0 0');
  for (const l of lines.filter((x) => /^k-node/.test(x) && !x.includes('not-rendered'))) assert.deepEqual(body(l).slice(5, 7), ['0', '0'], l);
  // V_ref is the 240 px part left of the panel. V_live runs to 1440 until the seed opens the panel (S2-T11a): recorded, not a failure here.
  for (const n of [0, 1, 2]) assert.match(lines.find((l) => l.startsWith(`k-node--shots.${n} `)), / vis 780 \d+ \d+ 320 780 \d+ 240 320$/);
  assert.deepEqual(framing, []);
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
  assert.equal(left.lines.find((l) => l.startsWith('k-node--scenes.0 ')), 'k-node--scenes.0 hidden 0 0 154 340 0 0 framing');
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
