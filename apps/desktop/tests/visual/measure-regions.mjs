// Usage: node tests/visual/measure-regions.mjs [<screen>...]
// Measures region boxes in the handoff reference HTML, with the design styles routed in (PLAN.final S1-T04).
// The reference links `ds/kine/<path>`, the files sit at `REF/ds/<path>`; every such request (fonts included) is
// routed there. Exits 1 if a stylesheet fails to load or the page background is not the dark `--bg` from
// `REF/ds/tokens.css`, so an unstyled page never writes boxes.
// Writes regions/<screen>.txt (`<name> <x> <y> <w> <h>`, the regions.sh argument form) and
// regions/<screen>.icons.txt (`<region> icon.<i> <x> <y> <w> <h> glyph=<hash>`, every svg.k-icon inside the region) and,
// for screens with a tab strip, regions/<screen>.masks.txt (`tabstrip <x> <y> <w> <h>`: union of the `.k-tab` boxes after the first).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REF_DIR = path.resolve(HERE, '../../../../docs/kine-system-design-handoff/design/reference');
export const REGIONS_DIR = path.join(HERE, 'regions');

/** Viewport per screen (SCREEN-MAP, PLAN.final §3). */
export const SCREENS = {
  'canvas-full-pipeline': [3528, 1560],
  'canvas-app-view': [1440, 900],
  'canvas-node-spec': [1480, 2680],
  'scene-review': [1440, 1640],
  'scene-approved': [1440, 1640],
  'scene-approve-confirm': [1440, 1640],
  'home-a-history': [1440, 1480],
  'home-a-empty': [1440, 900],
  'home-spec': [1480, 2300],
};

/** Region selectors (PLAN.final S1-T04). `k-node--*` expands to every `k-node--<x>` class present on the page. */
export const REGION_CLASSES = [
  'k-node--*',
  'k-detail',
  'k-dialog',
  'k-inspector',
  'k-tree',
  'k-ctoolbar',
  'k-zoom',
  'k-minimap',
  'k-composer',
  'k-hgrid',
];

const ORIGIN = 'http://kine-reference.test';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };

/** `--bg` in the dark block of tokens.css, as the rgb() string getComputedStyle returns. */
export function darkBg(dsDir = path.join(REF_DIR, 'ds')) {
  const css = fs.readFileSync(path.join(dsDir, 'tokens.css'), 'utf8');
  const block = css.match(/\[data-theme="dark"\]\s*\{([^}]*)\}/);
  const hex = block?.[1].match(/--bg:\s*#([0-9a-fA-F]{6})\s*;/)?.[1];
  if (!hex) throw new Error('no dark --bg in tokens.css');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return `rgb(${r}, ${g}, ${b})`;
}

/** Maps a request path on the fake origin to a file: `ds/kine/<p>` and `fonts/<f>` to `<dsDir>/...`, else REF. */
function fileFor(urlPath, dsDir) {
  const p = decodeURIComponent(urlPath).replace(/^\/+/, '');
  if (p.startsWith('ds/kine/')) return path.join(dsDir, p.slice('ds/kine/'.length));
  const font = p.match(/(?:^|\/)fonts\/([^/]+)$/);
  if (font) return path.join(dsDir, 'fonts', font[1]);
  return path.join(REF_DIR, p);
}

/** Collects the boxes in the page. Runs in the browser. */
function collect(classes) {
  const round = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const names = [];
  for (const c of classes) {
    if (c.endsWith('*')) {
      const prefix = c.slice(0, -1);
      const found = new Set();
      for (const el of document.querySelectorAll(`[class*="${prefix}"]`))
        for (const k of el.classList) if (k.startsWith(prefix)) found.add(k);
      names.push(...found);
    } else names.push(c);
  }
  const regions = [];
  for (const cls of names) {
    [...document.querySelectorAll(`.${CSS.escape(cls)}`)].forEach((el, i) => {
      const icons = [...el.querySelectorAll('svg.k-icon')].map((svg) => ({ box: round(svg.getBoundingClientRect()), html: svg.innerHTML }));
      regions.push({ name: `${cls}.${i}`, box: round(el.getBoundingClientRect()), icons });
    });
  }
  return regions;
}

/** Union box of every `.k-tab` after the first (Home) in the title bar's tab strip; null when the page has no tab strip. Runs in the browser. */
function collectTabstrip() {
  const first = document.querySelector('.k-tab');
  if (!first) return null;
  const rest = [...first.parentElement.querySelectorAll('.k-tab')].slice(1);
  if (!rest.length) return null;
  const rects = rest.map((el) => el.getBoundingClientRect());
  const x0 = Math.min(...rects.map((r) => r.left)), y0 = Math.min(...rects.map((r) => r.top));
  const x1 = Math.max(...rects.map((r) => r.right)), y1 = Math.max(...rects.map((r) => r.bottom));
  return [Math.round(x0), Math.round(y0), Math.round(x1 - x0), Math.round(y1 - y0)];
}

/** Clips a box to the viewport; null when nothing is left. */
function clip([x, y, w, h], vw, vh) {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(vw, x + w), y1 = Math.min(vh, y + h);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/**
 * Measures one reference screen. Throws if a stylesheet fails or the page is not styled.
 * `dsDir` overrides where `ds/kine/*` is routed (tests use it to prove an unstyled page fails).
 */
export async function measure(screen, { dsDir = path.join(REF_DIR, 'ds'), browser, withMask = false } = {}) {
  const size = SCREENS[screen];
  if (!size) throw new Error(`unknown screen ${screen}`);
  const [vw, vh] = size;
  const own = !browser;
  const b = browser ?? (await chromium.launch());
  try {
    const page = await b.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
    const failures = [];
    await page.route(`${ORIGIN}/**`, async (route) => {
      const file = fileFor(new URL(route.request().url()).pathname, dsDir);
      if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: 'not found' });
      return route.fulfill({
        status: 200,
        contentType: TYPES[path.extname(file)] ?? 'application/octet-stream',
        body: fs.readFileSync(file),
      });
    });
    await page.route((u) => !u.href.startsWith(ORIGIN), (route) => {
      failures.push(`blocked ${route.request().url()}`);
      return route.abort();
    });
    page.on('requestfailed', (r) => {
      if (r.resourceType() === 'stylesheet') failures.push(`stylesheet failed ${r.url()}`);
    });
    page.on('response', (r) => {
      if (r.request().resourceType() === 'stylesheet' && r.status() !== 200)
        failures.push(`stylesheet ${r.status()} ${r.url()}`);
    });
    await page.goto(`${ORIGIN}/${screen}.html`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    if (failures.length) throw new Error(`${screen}: ${failures.join('; ')}`);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const want = darkBg(dsDir);
    if (bg !== want) throw new Error(`${screen}: body background ${bg}, expected dark --bg ${want}: page not styled`);
    const raw = await page.evaluate(collect, REGION_CLASSES);
    const regions = [];
    for (const r of raw) {
      const box = clip(r.box, vw, vh);
      if (!box) continue;
      const icons = r.icons
        .map((ic, i) => ({ name: `icon.${i}`, box: clip(ic.box, vw, vh), glyph: crypto.createHash('sha1').update(ic.html).digest('hex').slice(0, 8) }))
        .filter((ic) => ic.box);
      regions.push({ name: r.name, box, icons });
    }
    const tab = await page.evaluate(collectTabstrip);
    await page.close();
    if (withMask) return { regions, tabstrip: tab && clip(tab, vw, vh) };
    return regions;
  } finally {
    if (own) await b.close();
  }
}

/** `tabstrip <x> <y> <w> <h>`, the box the live-seeded gates mask (PLAN.final §3, Q19). */
export function formatMasks(tabstrip) {
  return `tabstrip ${tabstrip.join(' ')}\n`;
}

export function formatRegions(regions) {
  return regions.map((r) => `${r.name} ${r.box.join(' ')}\n`).join('');
}

export function formatIcons(regions) {
  return regions.flatMap((r) => r.icons.map((ic) => `${r.name} ${ic.name} ${ic.box.join(' ')} glyph=${ic.glyph}\n`)).join('');
}

async function main(argv) {
  const screens = argv.length ? argv : Object.keys(SCREENS);
  fs.mkdirSync(REGIONS_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const s of screens) {
      const { regions, tabstrip } = await measure(s, { browser, withMask: true });
      const maskFile = path.join(REGIONS_DIR, `${s}.masks.txt`);
      if (tabstrip) fs.writeFileSync(maskFile, formatMasks(tabstrip));
      else fs.rmSync(maskFile, { force: true });
      fs.writeFileSync(path.join(REGIONS_DIR, `${s}.txt`), formatRegions(regions));
      fs.writeFileSync(path.join(REGIONS_DIR, `${s}.icons.txt`), formatIcons(regions));
      console.log(`${s}: ${regions.length} regions, ${regions.reduce((n, r) => n + r.icons.length, 0)} icons`);
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
