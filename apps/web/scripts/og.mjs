// Renders public/og.png (1200x630) in the V2 style. Run: pnpm --filter @kine/web og
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const b64 = (p) => fs.readFileSync(p).toString('base64');
const fontDir = path.dirname(require.resolve('@fontsource-variable/big-shoulders-display/package.json')) + '/files';
const display = b64(path.join(fontDir, 'big-shoulders-display-latin-wght-normal.woff2'));
const mono = b64(path.join(root, 'public/fonts/JetBrainsMono-latin-variable.woff2'));
const icon = b64(path.join(root, 'public/favicon.svg'));
const shot = b64(path.join(root, 'src/assets/canvas.png'));
const html = `<style>
@font-face{font-family:D;src:url(data:font/woff2;base64,${display});font-weight:100 900}
@font-face{font-family:M;src:url(data:font/woff2;base64,${mono});font-weight:100 800}
body{margin:0;width:1200px;height:630px;background:#5c2dfb;color:#fff8f0;position:relative;overflow:hidden}
.s{position:absolute;left:56px;top:48px;right:56px;border:2px solid #fff8f0;display:flex;font:600 15px M;letter-spacing:.06em;text-transform:uppercase}
.s div{padding:8px 14px;border-right:2px solid #fff8f0;flex:1}.s div:last-child{border:0}
h1{position:absolute;left:52px;top:132px;margin:0;font:800 168px/0.86 D;text-transform:uppercase}
.m{position:absolute;left:700px;top:470px;width:600px;border:3px solid #0e0f13;border-radius:10px 10px 0 0}
img.i{position:absolute;right:56px;bottom:40px;width:56px}
</style>
<div class="s"><div>Prod KINE</div><div>Scene 01</div><div>Take 01</div><div>16:9</div><div>MIT</div></div>
<h1>Script to<br>final cut.</h1>
<img class="m" src="data:image/png;base64,${shot}">
<img class="i" src="data:image/svg+xml;base64,${icon}">`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(root, 'public/og.png') });
await browser.close();
console.log('wrote public/og.png');
