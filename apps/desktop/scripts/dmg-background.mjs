// Renders the DMG window background (build/dmg/background.html) to build/dmg/background.png (660x400) and
// background@2x.png (1320x800). electron-builder joins the pair into a Retina TIFF (dmg.background in electron-builder.yml).
// Usage: node scripts/dmg-background.mjs   (needs the apps/web dev dependencies: playwright, @fontsource-variable/*)
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(here, '..', 'build', 'dmg');
const web = createRequire(path.join(here, '..', '..', 'web', 'package.json'));
const { chromium } = web('playwright');
const font = (pkg, file) => pathToFileURL(web.resolve(`${pkg}/files/${file}`)).href;
const html = readFileSync(path.join(dir, 'background.html'), 'utf8')
  .replace('FONT_DISPLAY', font('@fontsource-variable/big-shoulders-display', 'big-shoulders-display-latin-wght-normal.woff2'))
  .replace('FONT_TEXT', font('@fontsource-variable/hanken-grotesk', 'hanken-grotesk-latin-wght-normal.woff2'));
const tmp = path.join(dir, '.render.html');
writeFileSync(tmp, html);
const browser = await chromium.launch();
for (const [scale, name] of [[1, 'background.png'], [2, 'background@2x.png']]) {
  const page = await browser.newPage({ viewport: { width: 660, height: 400 }, deviceScaleFactor: scale });
  await page.goto(pathToFileURL(tmp).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(dir, name) });
  await page.close();
}
await browser.close();
import('node:fs').then((fs) => fs.rmSync(tmp));
