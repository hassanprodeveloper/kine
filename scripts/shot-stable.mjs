// Usage: node scripts/shot-stable.mjs <url> <out.png> <width> <height> [theme=dark]
// The handoff's shot.mjs (same Chromium path, viewport, theme and animation freeze), plus a readiness wait:
// every <img> loaded and decoded, fonts ready, two frames painted, then shots are taken until two in a row
// are byte-identical (max 6). Under load the plain shot caught half-loaded images and late fonts, which
// made multi-screen gates fail on a different screen each run.
import { chromium } from 'playwright';
const [url, out, w, h, theme = 'dark'] = process.argv.slice(2);
if (!url || !out || !w || !h) { console.error('usage: shot-stable.mjs <url> <out.png> <w> <h> [theme]'); process.exit(2); }
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
await p.goto(url, { waitUntil: 'networkidle' });
await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
await p.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
await p.evaluate(async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map((i) => (i.complete ? i.decode().catch(() => {}) : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 10000); }))));
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
});
let prev = null, buf = null, stable = false;
for (let i = 0; i < 6 && !stable; i++) {
  if (i) await p.waitForTimeout(400);
  buf = await p.screenshot();
  stable = prev !== null && buf.equals(prev);
  prev = buf;
}
const { writeFileSync } = await import('node:fs');
writeFileSync(out, buf);
await b.close();
console.log('wrote', out, stable ? '(stable)' : '(not stable after 6 shots)');
