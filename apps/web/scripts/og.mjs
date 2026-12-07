// Renders public/og.png (1200x630) from the brand tokens with the bundled Inter font. Run: pnpm --filter @kine/web og
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const font = fs.readFileSync(path.join(root, 'public/fonts/Inter-latin-variable.woff2')).toString('base64');
const icon = fs.readFileSync(path.join(root, 'public/favicon.svg')).toString('base64');
const shot = fs.readFileSync(path.join(root, 'src/assets/canvas.png')).toString('base64');
const html = `<style>
@font-face{font-family:Inter;src:url(data:font/woff2;base64,${font});font-weight:100 900}
body{margin:0;width:1200px;height:630px;background:#121212;color:#ececec;font-family:Inter;position:relative;overflow:hidden}
.t{position:absolute;left:64px;top:64px;width:560px}
.b{display:flex;align-items:center;gap:14px;font-weight:700;font-size:34px}
h1{font-size:56px;line-height:1.08;letter-spacing:-.02em;margin:40px 0 18px}
p{font-size:24px;color:#b4b4b4;margin:0}
.s{position:absolute;left:660px;top:120px;width:900px;border:1px solid #3a3a3a;border-radius:14px;box-shadow:0 24px 64px #000a}
</style>
<div class="t"><div class="b"><img src="data:image/svg+xml;base64,${icon}" width="48" height="48">Kine</div>
<h1>Script to final cut, with characters that stay the same.</h1><p>Open-source AI film studio for macOS and Windows.</p></div>
<img class="s" src="data:image/png;base64,${shot}">`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.screenshot({ path: path.join(root, 'public/og.png') });
await browser.close();
console.log('wrote public/og.png');
