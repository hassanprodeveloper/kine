// Usage: node scripts/design-probe.mjs <url> [width=1440] [height=900]
// The slice closer's measurable design checks (docs/ui-kit/DESIGN-CHECKS.md), run in dark and light on one fixture URL.
// Prints one line per finding and "probe: N findings" last. Exit 1 when N > 0. Findings with the prefix "advisory" do not count.
import { chromium } from 'playwright';
const [url, w = '1440', h = '900'] = process.argv.slice(2);
if (!url) { console.error('usage: design-probe.mjs <url> [w] [h]'); process.exit(2); }
const b = await chromium.launch();
let hard = 0;
for (const theme of ['dark', 'light']) {
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
  await p.addStyleTag({ content: '*{animation:none!important;transition:none!important}' });
  await p.evaluate(async () => { await document.fonts.ready; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); });
  const found = await p.evaluate(() => {
    const out = [];
    const q = (el) => {
      const id = el.getAttribute('data-testid') || el.getAttribute('aria-label') || el.id || '';
      const cls = typeof el.className === 'string' ? el.className.split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
      return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}${id ? `[${id}]` : ''}`;
    };
    const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r, g, b, a }; };
    const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
    const bgOf = (el) => {
      const chain = [];
      for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { chain.push(c); if (c.a >= 1) break; } }
      let acc = { r: 255, g: 255, b: 255, a: 1 };
      if (chain.length && chain[chain.length - 1].a < 1) acc = parse(getComputedStyle(document.documentElement).backgroundColor) ?? acc;
      for (let i = chain.length - 1; i >= 0; i--) acc = over(chain[i], acc);
      return acc;
    };
    const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05; };
    const seen = new Set();
    // 1. text contrast (4.5:1, or 3:1 for large text)
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el) || el.closest('svg,canvas,video,img')) continue;
      const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
      if (!own || el.closest('[disabled],[aria-disabled="true"],[data-disabled]')) continue;
      const s = getComputedStyle(el); const fg = parse(s.color); if (!fg) continue;
      const bg = bgOf(el); const text = over(fg, bg); const r = ratio(text, bg);
      const px = parseFloat(s.fontSize); const large = px >= 24 || (px >= 18.66 && +s.fontWeight >= 700);
      if (r < (large ? 3 : 4.5)) { const k = `c|${q(el)}|${own}`; if (!seen.has(k)) { seen.add(k); out.push(`contrast ${r.toFixed(1)}:1 "${own.slice(0, 40)}" in ${q(el)}`); } }
    }
    // 2. truncated text
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el)) continue; const s = getComputedStyle(el);
      if ((s.textOverflow === 'ellipsis' || s.overflow === 'hidden') && el.scrollWidth > el.clientWidth + 1 && (el.textContent ?? '').trim() && (el.textContent ?? '').length < 120) {
        const k = `t|${q(el)}|${el.textContent}`; if (!seen.has(k)) { seen.add(k); out.push(`truncated "${el.textContent.trim().slice(0, 50)}" in ${q(el)} (${el.scrollWidth}px > ${el.clientWidth}px)`); }
      }
    }
    // 3. dialog and popover surfaces: a background, and a border or shadow
    for (const el of document.querySelectorAll('[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],.react-aria-Modal,.react-aria-Popover')) {
      if (!visible(el)) continue;
      if (el.getAttribute('role') === 'listbox' && !el.closest('.react-aria-Popover,[data-trigger],[role="dialog"],[role="menu"]')) continue; // an in-page list, not an overlay
      const s = getComputedStyle(el); const bg = parse(s.backgroundColor);
      const noBg = !bg || bg.a < 0.5; const noEdge = s.boxShadow === 'none' && (parseFloat(s.borderTopWidth) === 0 || s.borderTopStyle === 'none');
      if (noBg || noEdge) out.push(`no surface (${noBg ? 'background' : 'border or shadow'}) on ${q(el)}`);
    }
    // 4. a child wider than the card that holds it
    for (const el of document.querySelectorAll('body *')) {
      if (!visible(el)) continue; const par = el.parentElement; if (!par || par === document.body) continue;
      const ps = getComputedStyle(par); if (ps.overflow !== 'visible' || ps.position === 'static' && ps.display === 'inline') continue;
      const a = el.getBoundingClientRect(), c = par.getBoundingClientRect();
      if (par.children.length && c.width > 120 && a.width > c.width + 2 && getComputedStyle(el).position !== 'absolute') { const k = `w|${q(el)}|${q(par)}`; if (!seen.has(k)) { seen.add(k); out.push(`wider than its parent: ${q(el)} ${Math.round(a.width)}px in ${q(par)} ${Math.round(c.width)}px`); } }
    }
    // 5. near-miss left edges among headings and rows (advisory)
    const lefts = new Map();
    for (const el of document.querySelectorAll('h1,h2,h3,[role="row"],[role="option"],[role="menuitem"],[role="treeitem"],label')) {
      if (!visible(el)) continue; const x = Math.round(el.getBoundingClientRect().left); lefts.set(x, (lefts.get(x) ?? 0) + 1);
    }
    const xs = [...lefts.keys()].sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++) { const d = xs[i + 1] - xs[i]; if (d >= 2 && d <= 24 && lefts.get(xs[i]) >= 2 && lefts.get(xs[i + 1]) >= 2) out.push(`advisory two left edges ${xs[i]} and ${xs[i + 1]} (${lefts.get(xs[i])} and ${lefts.get(xs[i + 1])} elements)`); }
    // 6. a disclosure cue on a row that cannot expand
    for (const el of document.querySelectorAll('[class*="chev"],[data-chevron]')) {
      if (!visible(el)) continue; const row = el.closest('[role="row"],[role="treeitem"],[role="button"],button'); if (row && !row.hasAttribute('aria-expanded') && !row.hasAttribute('aria-haspopup') && !row.hasAttribute('aria-selected')) out.push(`advisory chevron on a row without aria-expanded: ${q(row)}`);
    }
    return out;
  });
  for (const f of found) { console.log(`[${theme}] ${f}`); if (!f.startsWith('advisory')) hard++; }
  await p.close();
}
await b.close();
console.log(`probe: ${hard} findings`);
process.exit(hard ? 1 : 0);
