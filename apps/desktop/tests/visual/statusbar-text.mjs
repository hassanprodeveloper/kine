// Usage (from apps/desktop):
//   node tests/visual/statusbar-text.mjs --measure <screen>   writes statusbar/<screen>.txt from the reference HTML
//   FIXTURE_PORT=5180 node tests/visual/statusbar-text.mjs <screen>   checks ?fixture=<screen>&source=live against the file
// The status-bar text check (S5-T09b, re-review N1): the text of each `.k-statusbar` item (the `.k-statusbar__item`s, then
// every item after `.k-statusbar__spacer`), in DOM order, one per line. Measured from the reference, never typed. A region
// diff cannot see these items, so a live status bar must equal the file line for line. The screen list is the set of
// files in statusbar/: a later row adds a screen by adding its measured file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { openReference, SCREENS } from './measure-regions.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const STATUSBAR_DIR = path.join(HERE, 'statusbar');

/** The status bar's items in DOM order (spacer left out). Runs against any page; an empty list when there is no status bar. */
export async function readItems(page) {
  return page.evaluate(() => {
    const bar = document.querySelector('.k-statusbar');
    if (!bar) return [];
    return [...bar.children].filter((el) => !el.classList.contains('k-statusbar__spacer')).map((el) => (el.textContent ?? '').replace(/\s+/g, ' ').trim());
  });
}

/** Compares two item lists line for line. Returns the problems (empty = equal). */
export function compareItems(actual, expected) {
  const problems = [];
  const n = Math.max(actual.length, expected.length);
  for (let i = 0; i < n; i++) {
    if (actual[i] === undefined) problems.push(`item ${i + 1}: missing, expected "${expected[i]}"`);
    else if (expected[i] === undefined) problems.push(`item ${i + 1}: unexpected "${actual[i]}"`);
    else if (actual[i] !== expected[i]) problems.push(`item ${i + 1}: "${actual[i]}", expected "${expected[i]}"`);
  }
  return problems;
}

export function readExpected(screen, dir = STATUSBAR_DIR) {
  return fs.readFileSync(path.join(dir, `${screen}.txt`), 'utf8').split('\n').filter((l) => l !== '');
}

/** Measures the reference page and writes statusbar/<screen>.txt. */
export async function measure(screen, { browser, dir = STATUSBAR_DIR } = {}) {
  const b = browser ?? (await chromium.launch());
  try {
    const page = await openReference(screen, b);
    const items = await readItems(page);
    await page.close();
    if (items.length === 0) throw new Error(`${screen}: the reference has no .k-statusbar items`);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${screen}.txt`), `${items.join('\n')}\n`);
    return items;
  } finally {
    if (!browser) await b.close();
  }
}

/** Opens the live fixture and compares its status bar with the measured file. Returns the problems. */
export async function check(screen, { port = Number(process.env['FIXTURE_PORT'] ?? 5180), browser, dir = STATUSBAR_DIR } = {}) {
  const size = SCREENS[screen];
  if (!size) throw new Error(`unknown screen ${screen}`);
  const expected = readExpected(screen, dir);
  const b = browser ?? (await chromium.launch());
  try {
    const page = await b.newPage({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 1 });
    await page.goto(`http://localhost:${port}/?fixture=${screen}&source=live`, { waitUntil: 'networkidle' });
    // The three status queries answer after the first paint: wait until the bar has its items or the timeout passes.
    await page.waitForFunction((n) => (document.querySelector('.k-statusbar')?.children.length ?? 0) - 1 >= n, expected.length, { timeout: 5000 }).catch(() => {});
    const actual = await readItems(page);
    await page.close();
    return compareItems(actual, expected);
  } finally {
    if (!browser) await b.close();
  }
}

/** The screens with a measured file. */
export const statusbarScreens = (dir = STATUSBAR_DIR) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.txt')).map((f) => f.slice(0, -4)).sort() : [];

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const measuring = args[0] === '--measure';
  const screen = measuring ? args[1] : args[0];
  if (!screen) {
    console.error('usage: statusbar-text.mjs [--measure] <screen>');
    process.exit(2);
  }
  try {
    if (measuring) {
      const items = await measure(screen);
      console.log(`${screen}: ${items.length} items -> statusbar/${screen}.txt`);
    } else {
      const problems = await check(screen);
      if (problems.length) {
        for (const p of problems) console.log(`FAIL statusbar ${screen}: ${p}`);
        process.exit(1);
      }
      console.log(`ok   statusbar ${screen}`);
    }
  } catch (e) {
    console.error(`FAIL statusbar ${screen}: ${e instanceof Error ? e.message : e}`);
    process.exit(1);
  }
}
