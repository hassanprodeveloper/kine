// Usage: node tests/visual/measure-regions.mjs [<screen>...]
// Measures region boxes in the handoff reference HTML, with the design styles routed in (PLAN.final S1-T04).
// The reference links `ds/kine/<path>`, the files sit at `REF/ds/kine/<path>`; every such request (fonts included) is
// routed there. Exits 1 if a stylesheet fails to load or the page background is not the dark `--bg` from
// `REF/ds/kine/tokens.css`, so an unstyled page never writes boxes.
// Writes regions/<screen>.txt (`<name> <x> <y> <w> <h>`, the regions.sh argument form) and
// regions/<screen>.icons.txt (`<region> icon.<i> <x> <y> <w> <h> glyph=<hash>`, every svg.k-icon inside the region) and,
// for screens with a tab strip, regions/<screen>.masks.txt (`tabstrip <x> <y> <w> <h>`: union of the `.k-tab` boxes after the first).
//
// and, for the five screens whose `.k-canvas` has an absolutely positioned first child (PLAN.final §3 rule 7, S2-T10e),
// regions/<screen>.view.txt: `view <x> <y>` (node layer origin minus `.k-canvas` origin), `pane <x> <y> <w> <h>` (the
// `.k-canvas` box) and one `over <class> <x> <y> <w> <h>` per over-pane element that overlaps the pane with positive area.
//
// Parts and live-only masks (PLAN.final §3 rule 8, S2-T10f): the static run also appends one `<part>.<i> <x> <y> <w> <h>`
// line per element of the fixed selector list PART_SELECTORS (below) to regions/<screen>.txt, and writes
// regions/<screen>.livemasks.txt: `<region-or-part> <kind> <x> <y> <w> <h>` for the kinds `count`, `u29` and `u31`,
// one line for the region `full` and for every region or part of the screen that the box overlaps. Applied by
// `regions.sh -k` on live runs only.
//
// Usage: FIXTURE_PORT=5180 node tests/visual/measure-regions.mjs --live <screen>
// Live node boxes (PLAN.final §3 "Live node regions", S2-T10c): opens `?fixture=<screen>&source=live` on the running
// fixture server at the SCREEN-MAP size and writes out/visual/<screen>.live.txt, generated per run and never committed:
// `<name> <x> <y> <w> <h> <dx> <dy> [off]` per region whose live element is inside `.react-flow__viewport` (`dx dy` =
// live origin - reference origin), `<name> not-rendered` per region with no live element. Exits 1 if the viewport
// scale is not 1, the page does not render, or a selector's live count differs from the reference count, or an `img`
// inside a measured region is not `complete` with `naturalWidth > 0` (rule 8). A part selector with N live elements
// (N below the reference count) gets lines for its first N indices and `not-rendered` for the rest; the parts of
// `k-detail` and `k-dialog` (outside the pane) get a live box and `dx dy` like a node but no `off`, class or framing.
// A region whose parts are `not-rendered` gets one `shrink <region> <h>` line (the summed reference heights of those
// parts), which `regions.sh -l` and the hidden-line size check subtract from the reference size.
// On a framed screen (view file whose pane is not the whole artboard, §3 rule 7) the lines are classified full,
// partial (`... vis <V_live> <V_ref>`) or hidden (`<name> hidden <x> <y> <w> <h> <dx> <dy>`), carry the flags `off` and
// `framing`, and the file ends with one `overmask <x> <y> <w> <h>` line per over-pane box that overlaps a pane.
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
  // S6-T03: the eleven variant-A setup, Providers and Skills screens (SCREEN-MAP sizes).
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

/** The eleven S6 screens (Build amendment 6). They add `S6_REGION_CLASSES` and the S6 parts; the other screens' files never change. */
export const S6_SCREENS = [
  'setup-a1-welcome',
  'setup-a2-claude-code',
  'setup-a3-providers',
  'setup-a4-storage',
  'setup-a5-ready',
  'setup-spec',
  'providers-list',
  'providers-empty',
  'providers-add-dialog',
  'skills-list-editor',
  'providers-skills-spec',
];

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

/** Extra region selectors on the S6 screens only (after `REGION_CLASSES`, so the old screens' region files stay as they were). */
export const S6_REGION_CLASSES = ['k-steps', 'k-fact', 'k-sidebar', 'k-banner', 'k-statusbar', 'k-empty', 'k-progress'];

/**
 * Extra region selectors of single screens, after the common ones (S2-T15): the video card specimens of canvas-node-spec, one
 * line per `k-vcard--<state>`, expanded like `k-node--*`. Per screen, so that no other screen's regions file gains card lines.
 */
export const EXTRA_REGION_CLASSES = { 'canvas-node-spec': ['k-vcard--*'] };

/** The region selectors of a screen, in the order they are written. */
export const regionClassesFor = (screen) => [
  ...REGION_CLASSES,
  ...(S6_SCREENS.includes(screen) ? S6_REGION_CLASSES : []),
  ...(EXTRA_REGION_CLASSES[screen] ?? []),
];

const SCENES_SCREENS = ['canvas-full-pipeline', 'canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved'];
const SCENE_SCREENS = ['scene-review', 'scene-approve-confirm', 'scene-approved'];

/**
 * Part selectors (PLAN.final §3 rule 8, S2-T10f): the fixed list, per screen. A part is named `<part>.<i>` in DOM order.
 * `region` is the region the part belongs to (its size check subtracts the `not-rendered` parts); `inPane` says the part
 * lies inside `.react-flow__viewport` (framed and classified like a node) or outside the pane (`k-detail`, `k-dialog`).
 */
export const PART_SELECTORS = {
  'scenes-head': { sel: '.k-node--scenes > .k-node__head', region: 'k-node--scenes.0', inPane: true, screens: SCENES_SCREENS },
  'scenes-row': { sel: '.k-node--scenes .k-srow', region: 'k-node--scenes.0', inPane: true, screens: SCENES_SCREENS },
  'scenes-foot': { sel: '.k-node--scenes > .k-node__foot', region: 'k-node--scenes.0', inPane: true, screens: SCENES_SCREENS },
  'detail-head': { sel: '.k-detail > .k-inspector__head', region: 'k-detail.0', inPane: false, screens: SCENE_SCREENS },
  'detail-section': { sel: '.k-detail .k-section', region: 'k-detail.0', inPane: false, screens: SCENE_SCREENS },
  'detail-foot': { sel: '.k-detail > :last-child', region: 'k-detail.0', inPane: false, screens: SCENE_SCREENS },
  'dialog-part': { sel: '.k-dialog > *', region: 'k-dialog.0', inPane: false, screens: ['scene-approve-confirm'] },
  // S6-T03 (no region: these screens have no framed canvas and no live node boxes; the parts are cut at their reference boxes).
  'setup-row': { sel: '.k-setup', region: null, inPane: false, screens: ['setup-a2-claude-code', 'setup-a3-providers', 'setup-a4-storage', 'setup-a5-ready', 'setup-spec', 'providers-list', 'skills-list-editor', 'providers-skills-spec'] },
  step: { sel: '.k-step', region: null, inPane: false, screens: ['setup-a2-claude-code', 'setup-a3-providers', 'setup-a4-storage', 'setup-a5-ready', 'setup-spec'] },
  'model-row': { sel: '.k-model', region: null, inPane: false, screens: ['providers-list'] },
  section: { sel: '.k-inspector .k-section, .k-detail .k-section', region: null, inPane: false, screens: ['providers-list', 'skills-list-editor'] },
};

/** The part names of a screen, in the order they are written. */
export const partsFor = (screen) => Object.keys(PART_SELECTORS).filter((n) => PART_SELECTORS[n].screens.includes(screen));

/**
 * Live-only mask boxes (rule 8). `sel` is matched inside the elements of `nodes` (or the whole page); `first` keeps the
 * first N of those; `match` keeps the elements whose text contains it (the scenes ghost, not the "more sheets" one). `count`: a `.k-node__sub` that counts items the reference does not draw (the Scenes footer; the S01
 * and S02 Shots head and footer texts, not S03's). `u29`: the selected Scenes row's title. `u31`: the scenes ghost row.
 */
export const LIVE_MASKS = [
  { kind: 'count', nodes: '.k-node--scenes', sel: ':scope > .k-node__foot > .k-node__sub', screens: SCENES_SCREENS },
  { kind: 'count', nodes: '.k-node--shots', first: 2, sel: ':scope > .k-node__head > .k-node__sub, :scope > .k-node__foot > .k-node__sub', screens: SCENES_SCREENS },
  { kind: 'u29', nodes: '.k-node--scenes', sel: '.k-srow--selected .k-srow__title', screens: SCENE_SCREENS },
  { kind: 'u31', sel: '.k-ghost', match: ' more scenes.', screens: SCENES_SCREENS },
];

/** Where the reference's `ds/kine/<path>` URLs resolve on disk. */
export const DS_DIR = path.join(REF_DIR, 'ds', 'kine');
const ORIGIN = 'http://kine-reference.test';
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };

/** `--bg` in the dark block of tokens.css, as the rgb() string getComputedStyle returns. */
export function darkBg(dsDir = DS_DIR) {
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

/** Boxes of the part selectors in the page. Runs in the browser. */
function collectParts(parts) {
  const round = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  return parts.map(([name, sel]) => ({ name, boxes: [...document.querySelectorAll(sel)].map((el) => round(el.getBoundingClientRect())) }));
}

/** Boxes of the live-only mask elements (LIVE_MASKS) and of every over-pane element. Runs in the browser. */
function collectMasks({ specs, over }) {
  const round = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const found = [];
  for (const m of specs) {
    const roots = m.nodes ? [...document.querySelectorAll(m.nodes)].slice(0, m.first ?? Infinity) : [document];
    for (const n of roots)
      for (const el of n.querySelectorAll(m.sel)) {
        if (m.match && !(el.textContent ?? '').includes(m.match)) continue;
        found.push({ kind: m.kind, box: round(el.getBoundingClientRect()) });
      }
  }
  return { found, over: over.flatMap((sel) => [...document.querySelectorAll(sel)].map((el) => round(el.getBoundingClientRect()))) };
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

/** Opening view of the canvas (rule 7). Null when `.k-canvas` has no absolutely positioned first child. Runs in the browser. */
function collectView(over) {
  const round = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const canvas = document.querySelector('.k-canvas');
  const layer = canvas?.firstElementChild;
  if (!canvas || !layer || getComputedStyle(layer).position !== 'absolute') return null;
  const c = round(canvas.getBoundingClientRect());
  const l = round(layer.getBoundingClientRect());
  const found = [];
  for (const sel of over)
    for (const el of document.querySelectorAll(sel)) found.push({ cls: sel.slice(1), box: round(el.getBoundingClientRect()) });
  return { view: [l[0] - c[0], l[1] - c[1]], pane: c, over: found };
}

/** Clips a box to the viewport; null when nothing is left. */
function clip([x, y, w, h], vw, vh) {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(vw, x + w), y1 = Math.min(vh, y + h);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/**
 * Opens a reference page with the design styles routed in, on a viewport of the screen's size. Throws if a stylesheet
 * fails or the page is not styled. The caller closes the page. Tests probe the reference DOM through it.
 */
export async function openReference(screen, b, dsDir = DS_DIR) {
  const size = SCREENS[screen];
  if (!size) throw new Error(`unknown screen ${screen}`);
  const [vw, vh] = size;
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
  if (failures.length) {
    await page.close();
    throw new Error(`${screen}: ${failures.join('; ')}`);
  }
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const want = darkBg(dsDir);
  if (bg !== want) {
    await page.close();
    throw new Error(`${screen}: body background ${bg}, expected dark --bg ${want}: page not styled`);
  }
  return page;
}

/**
 * Measures one reference screen. Throws if a stylesheet fails or the page is not styled.
 * `dsDir` overrides where `ds/kine/*` is routed (tests use it to prove an unstyled page fails).
 * With `withMask` the result is `{ regions, tabstrip, view, parts, livemasks }`: `parts` are `{ name, box }` for the
 * screen's part selectors (rule 8), `livemasks` are `{ region, kind, box }` (`region` is `full` or a region or part name).
 */
export async function measure(screen, { dsDir = DS_DIR, browser, withMask = false } = {}) {
  const size = SCREENS[screen];
  if (!size) throw new Error(`unknown screen ${screen}`);
  const [vw, vh] = size;
  const own = !browser;
  const b = browser ?? (await chromium.launch());
  try {
    const page = await openReference(screen, b, dsDir);
    const raw = await page.evaluate(collect, regionClassesFor(screen));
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
    const rawView = await page.evaluate(collectView, OVER_PANE);
    const rawParts = await page.evaluate(collectParts, partsFor(screen).map((n) => [n, PART_SELECTORS[n].sel]));
    const rawMasks = await page.evaluate(collectMasks, { specs: LIVE_MASKS.filter((m) => m.screens.includes(screen)), over: OVER_PANE });
    const overBoxes = rawMasks.over.map((o) => clip(o, vw, vh)).filter(Boolean);
    await page.close();
    const viewInfo = rawView && {
      view: rawView.view,
      pane: rawView.pane,
      over: rawView.over.filter((o) => intersects(o.box, rawView.pane)),
    };
    if (!withMask) return regions;
    // A part wholly outside the viewport is not written (as for a region); the index stays the DOM index.
    const parts = rawParts.flatMap((p) =>
      p.boxes.flatMap((box, i) => {
        const c = clip(box, vw, vh);
        return c ? [{ name: `${p.name}.${i}`, box: c }] : [];
      }),
    );
    // A mask line for each region or part whose box contains the mask box (a mask box is node-layer text, so the regions and
    // parts that sit over the pane, `k-detail` and `k-dialog` and their parts among them, never get one), and one for
    // `full`: the part of the box that no over-pane element covers (a text under the panel or the dialog is not drawn,
    // and masking it would mask that element's own pixels). A box wholly covered gets no `full` line.
    const owners = [...regions, ...parts].filter((o) => !isOverPane(o.name));
    const livemasks = [];
    for (const m of rawMasks.found) {
      const box = clip(m.box, vw, vh);
      if (!box) continue;
      const seen = visiblePart(box, overBoxes);
      if (seen) livemasks.push({ region: 'full', kind: m.kind, box: seen });
      for (const o of owners) if (contains(o.box, box)) livemasks.push({ region: o.name, kind: m.kind, box });
    }
    return { regions, tabstrip: tab && clip(tab, vw, vh), view: viewInfo, parts, livemasks };
  } finally {
    if (own) await b.close();
  }
}

/** `tabstrip <x> <y> <w> <h>`, the box the live-seeded gates mask (PLAN.final §3, Q19). */
export function formatMasks(tabstrip) {
  return `tabstrip ${tabstrip.join(' ')}\n`;
}

/** The view file body (rule 7): `view`, `pane`, then one `over` line per over-pane element. */
export function formatView({ view, pane, over }) {
  return [`view ${view.join(' ')}`, `pane ${pane.join(' ')}`, ...over.map((o) => `over ${o.cls} ${o.box.join(' ')}`)].join('\n') + '\n';
}

/** Parses regions/<screen>.view.txt; null when the screen has none. */
export function readView(screen, dir = REGIONS_DIR) {
  const file = path.join(dir, `${screen}.view.txt`);
  if (!fs.existsSync(file)) return null;
  const out = { view: null, pane: null, over: [] };
  for (const l of fs.readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    const [k, ...r] = l.split(' ');
    if (k === 'view') out.view = r.map(Number);
    else if (k === 'pane') out.pane = r.map(Number);
    else if (k === 'over') out.over.push({ cls: r[0], box: r.slice(1).map(Number) });
  }
  return out;
}

/** The regions file body: the region lines, then the part lines (`<part>.<i> <x> <y> <w> <h>`, rule 8). */
export function formatRegions(regions, parts = []) {
  return [...regions, ...parts].map((r) => `${r.name} ${r.box.join(' ')}\n`).join('');
}

/** The live masks file body: `<region-or-part> <kind> <x> <y> <w> <h>`; `full` is the full-screen region. */
export function formatLiveMasks(livemasks) {
  return livemasks.map((m) => `${m.region} ${m.kind} ${m.box.join(' ')}\n`).join('');
}

export function formatIcons(regions) {
  return regions.flatMap((r) => r.icons.map((ic) => `${r.name} ${ic.name} ${ic.box.join(' ')} glyph=${ic.glyph}\n`)).join('');
}

/** Screens that get a view file (§3 rule 7): the node layer is the first child of `.k-canvas`. */
export const VIEW_SCREENS = ['canvas-full-pipeline', 'canvas-app-view', 'scene-review', 'scene-approve-confirm', 'scene-approved'];

/** Over-pane elements (PLAN.final §3 rule 6): everything drawn over the React Flow pane. */
export const OVER_PANE = ['.k-statusbar', '.k-detail', '.k-dialog', '.k-inspector', '.k-tree', '.k-ctoolbar', '.k-zoom', '.k-minimap', '.k-composer', '.k-hgrid'];

/** Parses regions/<screen>.txt lines into `{ name, cls, index, box }`. */
export function readRegions(screen, dir = REGIONS_DIR) {
  return fs
    .readFileSync(path.join(dir, `${screen}.txt`), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [name, ...n] = l.split(' ');
      const m = name.match(/^(.*)\.(\d+)$/);
      return { name, cls: m[1], index: Number(m[2]), box: n.slice(0, 4).map(Number) };
    });
}

/**
 * Count rule (§3 rule 4). Returns `{ measure, error }`: `measure` is how many reference indices (from 0) get a live box,
 * the rest are `not-rendered`. No live element: all not rendered. Otherwise the counts must match; on `canvas-node-spec`
 * fewer live than reference elements is allowed (spec-sheet exception), more is not. A part selector (`firstN`, rule 8)
 * takes the same exception on every screen: N live elements get the first N reference indices.
 */
export function matchCounts(screen, cls, refCount, liveCount, firstN = false) {
  if (liveCount === 0) return { measure: 0 };
  if (liveCount === refCount) return { measure: liveCount };
  if ((screen === 'canvas-node-spec' || firstN) && liveCount < refCount) return { measure: liveCount };
  return { measure: 0, error: `${cls}: ${liveCount} live elements, ${refCount} in the reference` };
}

/** Whether a region or part name belongs to an element drawn over the pane (OVER_PANE, or a part of the panel or dialog). */
const isOverPane = (name) => {
  const cls = name.replace(/\.\d+$/, '');
  return OVER_PANE.includes(`.${cls}`) || (!!PART_SELECTORS[cls] && !PART_SELECTORS[cls].inPane);
};

/**
 * The part of `box` that no over-pane box covers, as one rectangle: an over box that spans the box's full height (or
 * width) cuts it from the side it overlaps; one that cuts the middle or only a corner leaves the box whole. Null when
 * nothing is left.
 */
export function visiblePart(box, overs) {
  let [x0, y0, x1, y1] = [box[0], box[1], box[0] + box[2], box[1] + box[3]];
  for (const o of overs) {
    const [ox0, oy0, ox1, oy1] = [o[0], o[1], o[0] + o[2], o[1] + o[3]];
    if (ox0 >= x1 || ox1 <= x0 || oy0 >= y1 || oy1 <= y0) continue;
    if (oy0 <= y0 && oy1 >= y1) {
      if (ox0 <= x0) x0 = Math.max(x0, ox1);
      else if (ox1 >= x1) x1 = Math.min(x1, ox0);
    } else if (ox0 <= x0 && ox1 >= x1) {
      if (oy0 <= y0) y0 = Math.max(y0, oy1);
      else if (oy1 >= y1) y1 = Math.min(y1, oy0);
    }
    if (x1 <= x0 || y1 <= y0) return null;
  }
  return [x0, y0, x1 - x0, y1 - y0];
}

const contains = (a, b) => b[0] >= a[0] && b[1] >= a[1] && b[0] + b[2] <= a[0] + a[2] && b[1] + b[3] <= a[1] + a[3];
const intersects = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

/** §3 rule 6: the box lies inside the screenshot and the pane and touches no over-pane element. */
export function isOff(box, [vw, vh], pane, over) {
  const [x, y, w, h] = box;
  if (x < 0 || y < 0 || x + w > vw || y + h > vh) return true;
  if (!pane || x < pane[0] || y < pane[1] || x + w > pane[0] + pane[2] || y + h > pane[1] + pane[3]) return true;
  return over.some((o) => intersects(box, o));
}

/** Reads the live boxes in the page. Runs in the browser. */
function collectLive({ items, over }) {
  const round = (r) => [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
  const vp = document.querySelector('.react-flow__viewport');
  const pane = document.querySelector('.react-flow');
  let scale = null;
  if (vp) {
    const t = getComputedStyle(vp).transform;
    const v = t === 'none' ? [1, 0, 0, 1] : (t.match(/^matrix\((.*)\)$/)?.[1].split(',').map(Number) ?? [NaN, 0, 0, NaN]);
    scale = [v[0], v[3]];
  }
  return {
    scale,
    pane: pane ? round(pane.getBoundingClientRect()) : null,
    over: over.flatMap((sel) => [...document.querySelectorAll(sel)].map((el) => round(el.getBoundingClientRect()))).filter((b) => b[2] > 0 && b[3] > 0),
    classes: Object.fromEntries(
      items.map(([c, sel]) => [c, [...document.querySelectorAll(sel ?? `.${CSS.escape(c)}`)].map((el) => ({ box: round(el.getBoundingClientRect()), inViewport: !!vp && vp.contains(el) }))]),
    ),
    // An `img` inside a measured element that is not `complete` with `naturalWidth > 0` (rule 8, review MINOR 8).
    badImgs: [
      ...new Set(
        items.flatMap(([c, sel]) =>
          [...document.querySelectorAll(sel ?? `.${CSS.escape(c)}`)].flatMap((el) =>
            [...el.querySelectorAll('img')].filter((img) => !(img.complete && img.naturalWidth > 0)).map((img) => `${c}: ${(img.getAttribute('src') ?? '').slice(0, 60)}`),
          ),
        ),
      ),
    ],
  };
}

/**
 * Measures the live node boxes of one screen on the fixture server at `port`. Returns `{ lines, errors, notRendered, off }`.
 * `prepare(page)` runs after the page settled (tests pan or edit the page there).
 */
export async function measureLive(screen, { port = Number(process.env['FIXTURE_PORT'] ?? 5180), browser, prepare, regionsDir = REGIONS_DIR } = {}) {
  const size = SCREENS[screen];
  if (!size) throw new Error(`unknown screen ${screen}`);
  const refs = readRegions(screen, regionsDir);
  const viewFile = readView(screen, regionsDir);
  // Framed screen (rule 7): the reference pane is not the whole artboard.
  const framed = !!viewFile && !(viewFile.pane[0] === 0 && viewFile.pane[1] === 0 && viewFile.pane[2] === size[0] && viewFile.pane[3] === size[1]);
  const own = !browser;
  const b = browser ?? (await chromium.launch());
  try {
    const page = await b.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
    await page.goto(`http://localhost:${port}/?fixture=${screen}&source=live`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    await page.waitForSelector('.react-flow__viewport', { timeout: 10000 }).catch(() => {});
    await page.waitForSelector('.react-flow__node', { timeout: 5000 }).catch(() => {});
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    if (prepare) await prepare(page);
    const partClasses = [...new Set(refs.filter((r) => PART_SELECTORS[r.cls]).map((r) => r.cls))];
    const classes = [...new Set(refs.filter((r) => !PART_SELECTORS[r.cls]).map((r) => r.cls))];
    const items = [...classes.map((c) => [c, null]), ...partClasses.map((c) => [c, PART_SELECTORS[c].sel])];
    const live = await page.evaluate(collectLive, { items, over: OVER_PANE });
    await page.close();
    const errors = [];
    if (!live.scale) errors.push(`${screen}: the live page does not render (no .react-flow__viewport)`);
    else if (Math.abs(live.scale[0] - 1) > 1e-6 || Math.abs(live.scale[1] - 1) > 1e-6) errors.push(`${screen}: viewport scale ${live.scale.join(' ')}, expected 1`);
    for (const bad of live.badImgs) errors.push(`${screen}: img not loaded (complete with naturalWidth > 0 required) in ${bad}`);
    const lines = [], notRendered = [], off = [], framing = [], hidden = [];
    const refOver = framed ? viewFile.over.map((o) => o.box) : [];
    // Heights of the not-rendered parts, per region (rule 8): the size checks compare against the reference size minus them.
    const shrink = new Map();
    const measureOne = (r, el, { inPane = true, shrinkH = 0, shiftY = 0 } = {}) => {
      if (!inPane) {
        const [x, y, w, h] = el.box;
        lines.push(`${r.name} ${x} ${y} ${w} ${h} ${x - r.box[0]} ${y - r.box[1]}`);
        return;
      }
      if (!framed) {
        const [x, y, w, h] = el.box;
        const isOffScreen = isOff(el.box, size, live.pane, live.over);
        if (isOffScreen) off.push(r.name);
        lines.push(`${r.name} ${x} ${y} ${w} ${h} ${x - r.box[0]} ${y - r.box[1]}${isOffScreen ? ' off' : ''}`);
        return;
      }
      const out = classifyFramed(r.box, el.box, size, viewFile.pane, refOver, live.pane, live.over, shrinkH, shiftY);
      lines.push(`${r.name} ${out.text}`);
      if (out.off) off.push(r.name);
      if (out.framing) framing.push(r.name);
      if (out.hidden) hidden.push(r.name);
    };
    // Reference boxes of the not-rendered parts, per region: a part below one sits that much higher live, which is not a framing
    // mismatch (rule 8: the same subtraction as the size checks, applied to the offset; `shiftY` of `classifyFramed`).
    const missing = new Map();
    for (const cls of partClasses) {
      const { region } = PART_SELECTORS[cls];
      const n = live.classes[cls].length;
      for (const r of refs.filter((q) => q.cls === cls && q.index >= n)) missing.set(region, [...(missing.get(region) ?? []), r.box]);
    }
    const shiftFor = (region, box) => (missing.get(region) ?? []).filter((m) => m[1] < box[1]).reduce((a, m) => a + m[3], 0);
    for (const cls of partClasses) {
      const { region, inPane } = PART_SELECTORS[cls];
      const els = live.classes[cls];
      const mine = refs.filter((r) => r.cls === cls);
      const { measure, error } = matchCounts(screen, cls, Math.max(...mine.map((r) => r.index)) + 1, els.length, true);
      if (error) errors.push(`${screen}: ${error}`);
      for (const r of mine) {
        const el = r.index < measure ? els[r.index] : null;
        if (!el) {
          lines.push(`${r.name} not-rendered`);
          notRendered.push(r.name);
          shrink.set(region, (shrink.get(region) ?? 0) + r.box[3]);
          continue;
        }
        measureOne(r, el, { inPane, shiftY: shiftFor(region, r.box) });
      }
    }
    for (const cls of classes) {
      const els = live.classes[cls];
      // The `k-detail` and `k-dialog` regions of a screen with parts get a live box too (outside the pane, rule 8).
      const panel = partClasses.some((c) => PART_SELECTORS[c].region === `${cls}.0` && !PART_SELECTORS[c].inPane);
      const inNode = cls.startsWith('k-node--') || panel || (els.length > 0 && els.every((e) => e.inViewport));
      if (!inNode) continue;
      const mine = refs.filter((r) => r.cls === cls);
      const { measure, error } = matchCounts(screen, cls, mine.length, els.length);
      if (error) errors.push(`${screen}: ${error}`);
      for (const r of mine) {
        const el = r.index < measure ? els[r.index] : null;
        if (!el) {
          lines.push(`${r.name} not-rendered`);
          notRendered.push(r.name);
          continue;
        }
        measureOne(r, el, { inPane: !panel, shrinkH: shrink.get(r.name) ?? 0 });
      }
    }
    // Keep the reference file's order.
    const order = new Map(refs.map((r, i) => [r.name, i]));
    lines.sort((a, b2) => order.get(a.split(' ')[0]) - order.get(b2.split(' ')[0]));
    // `shrink <region> <h>` for a region with a live line and not-rendered parts (rule 8); regions.sh -l subtracts it.
    const hasBox = (n) => lines.some((l) => l.startsWith(`${n} `) && !l.startsWith(`${n} not-rendered`));
    const shrinkLines = [...shrink].filter(([n, h]) => h > 0 && hasBox(n)).map(([n, h]) => `shrink ${n} ${h}`);
    lines.push(...shrinkLines);
    // Canvas body (S4-T22, rule 5): one box shared by every node's offset, plus the over-pane elements it contains.
    if (screen === 'canvas-full-pipeline' && !framed && live.pane) lines.push(...bodyLines(size, live.pane, live.over, lines));
    if (framed) {
      const seen = new Set();
      for (const o of [...refOver, ...live.over.filter((o) => live.pane && overlap(o, live.pane))]) {
        const key = o.join(' ');
        if (seen.has(key)) continue;
        seen.add(key);
        lines.push(`overmask ${key}`);
      }
    }
    return { lines, errors, notRendered, off, framing, hidden };
  } finally {
    if (own) await b.close();
  }
}

/**
 * The body lines of a screen whose nodes share one offset (S4-T22). `lines` are the node lines (`<name> x y w h dx dy [flag]`).
 * Returns `body <x> <y> <w> <h> <dx> <dy>` (reference artboard ∩ live pane shifted by -(dx,dy)) and one `bodymask <x> <y> <w> <h>`
 * per over-pane element (live box) that intersects the moved box; `body offset-mismatch` when the nodes do not share one offset;
 * nothing when no node has a box.
 */
export function bodyLines(size, livePane, over, lines) {
  const offs = lines
    .map((l) => /^(?!overmask|shrink|bodymask|body )\S+ (-?\d+) (-?\d+) (\d+) (\d+) (-?\d+) (-?\d+)(?: off)?$/.exec(l))
    .filter(Boolean)
    .map((m) => [Number(m[5]), Number(m[6])]);
  if (!offs.length) return [];
  const [dx, dy] = offs[0];
  if (offs.some(([x, y]) => x !== dx || y !== dy)) return ['body offset-mismatch'];
  const box = overlap([0, 0, size[0], size[1]], [livePane[0] - dx, livePane[1] - dy, livePane[2], livePane[3]]);
  if (!box) return [];
  const moved = [box[0] + dx, box[1] + dy, box[2], box[3]];
  return [`body ${box.join(' ')} ${dx} ${dy}`, ...over.filter((o) => overlap(o, moved)).map((o) => `bodymask ${o.join(' ')}`)];
}

/** Intersection of two boxes; null when they share no area (an edge alone is not an overlap). */
function overlap(a, b) {
  const x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

/**
 * §3 rule 7 on a framed screen. `R` reference box, `L` raw live box, `P` reference pane, `refOver` reference over boxes,
 * `livePane` / `liveOver` from the live page. `shrinkH` is the summed height of the region's `not-rendered` parts (rule 8),
 * subtracted from the reference height in the hidden size check. `shiftY` is the summed height of the not-rendered parts above
 * this part in its region: it sits that much higher live, so the framing check compares `dy + shiftY` (the printed `dy` stays raw). Returns the line text (after the name) and the flags.
 */
export function classifyFramed(R, L, size, P, refOver, livePane, liveOver, shrinkH = 0, shiftY = 0) {
  const [vw, vh] = size;
  const cl = clip(L, vw, vh);
  const dx = cl ? cl[0] - R[0] : 0;
  const dy = cl ? cl[1] - R[1] : 0;
  const box = cl ?? [0, 0, 0, 0];
  const vref = overlap(R, P);
  const full = !!vref && vref.every((v, i) => v === R[i]) && !refOver.some((o) => overlap(R, o));
  // |dx| or |dy| over 1 px, or an empty clip(L), fails the region with `framing mismatch`.
  let framing = !cl || Math.abs(dx) > 1 || Math.abs(dy + shiftY) > 1;
  const nums = `${box.join(' ')} ${dx} ${dy}`;
  if (!vref) {
    // Hidden: the reference shows nothing of the node. Any part of the live box inside the live pane is a framing mismatch,
    // and so is a clip(L) more than 1 px wider or taller than R (review 2 of Build amendment 4).
    if (cl && (Math.abs(cl[2] - R[2]) > 1 || Math.abs(cl[3] - (R[3] - shrinkH)) > 1)) framing = true;
    if (livePane && overlap(L, livePane)) framing = true;
    return { text: `hidden ${nums}${framing ? ' framing' : ''}`, framing, hidden: !framing, off: false };
  }
  if (full) {
    const off = !!cl && isOff(cl, size, livePane, liveOver);
    return { text: `${nums}${off ? ' off' : ''}${framing ? ' framing' : ''}`, framing, off, hidden: false };
  }
  const vlive = livePane && cl ? overlap(cl, livePane) : null;
  const v = vlive ?? [0, 0, 0, 0];
  return { text: `${nums} vis ${v.join(' ')} ${vref.join(' ')}${vlive ? '' : ' off'}${framing ? ' framing' : ''}`, framing, off: !vlive, hidden: false };
}

async function live(screen) {
  const { lines, errors, notRendered, off, framing, hidden } = await measureLive(screen);
  fs.mkdirSync('out/visual', { recursive: true });
  fs.writeFileSync(path.join('out/visual', `${screen}.live.txt`), lines.length ? `${lines.join('\n')}\n` : '');
  for (const l of lines) console.log(l.includes('not-rendered') ? `${l.split(' ')[0]} not rendered` : l);
  if (off.length) console.log(`off screen: ${off.join(', ')}`);
  if (framing.length) console.log(`framing mismatch: ${framing.join(', ')}`);
  const boxes = lines.filter((l) => !/^(overmask|shrink) /.test(l)).length - notRendered.length;
  console.log(`${screen}: ${boxes} live boxes, ${notRendered.length} not rendered, ${hidden.length} hidden, ${off.length} off screen, ${framing.length} framing mismatch`);
  if (errors.length) {
    for (const e of errors) console.error(e);
    process.exit(1);
  }
}

async function main(argv) {
  if (argv[0] === '--live') {
    if (!argv[1]) throw new Error('usage: measure-regions.mjs --live <screen>');
    return live(argv[1]);
  }
  const screens = argv.length ? argv : Object.keys(SCREENS);
  fs.mkdirSync(REGIONS_DIR, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const s of screens) {
      const { regions, tabstrip, view, parts, livemasks } = await measure(s, { browser, withMask: true });
      const viewFile = path.join(REGIONS_DIR, `${s}.view.txt`);
      if (view && VIEW_SCREENS.includes(s)) fs.writeFileSync(viewFile, formatView(view));
      else fs.rmSync(viewFile, { force: true });
      const maskFile = path.join(REGIONS_DIR, `${s}.masks.txt`);
      if (tabstrip) fs.writeFileSync(maskFile, formatMasks(tabstrip));
      else fs.rmSync(maskFile, { force: true });
      fs.writeFileSync(path.join(REGIONS_DIR, `${s}.txt`), formatRegions(regions, parts));
      const liveMaskFile = path.join(REGIONS_DIR, `${s}.livemasks.txt`);
      if (livemasks.length) fs.writeFileSync(liveMaskFile, formatLiveMasks(livemasks));
      else fs.rmSync(liveMaskFile, { force: true });
      fs.writeFileSync(path.join(REGIONS_DIR, `${s}.icons.txt`), formatIcons(regions));
      console.log(`${s}: ${regions.length} regions, ${parts.length} parts, ${livemasks.length} live masks, ${regions.reduce((n, r) => n + r.icons.length, 0)} icons`);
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
