// Usage: node scripts/shot.mjs <url> <out.png> <width> <height> [theme=dark]
// Renders a page at an exact viewport with the same Chromium rendering path used for the reference PNGs.
import { chromium } from 'playwright';
const [url, out, w, h, theme = 'dark'] = process.argv.slice(2);
if (!url || !out || !w || !h) { console.error('usage: shot.mjs <url> <out.png> <w> <h> [theme]'); process.exit(2); }
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
await p.goto(url, { waitUntil: 'networkidle' });
await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
await p.evaluate(() => document.fonts.ready);
await p.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
await p.screenshot({ path: out });
await b.close();
console.log('wrote', out);
