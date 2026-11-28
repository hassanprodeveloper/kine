import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';

// DL-48: the renderer imports the design handoff's tokens.css and bundle.css once, from the read-only handoff folder.
const MAIN = fs.readFileSync(path.resolve('src/renderer/main.tsx'), 'utf8');
const DESIGN = path.resolve('../../docs/kine-system-design-handoff/design');

function cleanEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  return env;
}

let app: ElectronApplication;
let page: Page;
let dataDir: string;

test.beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-e2e-ui-'));
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...cleanEnv(), KINE_USER_DATA: dataDir } });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // The app itself starts on onboarding now (no placeholder): these checks run against the test-only gallery (same frame, tokens, fonts).
  await page.evaluate(() => {
    location.hash = '#ui-gallery';
    location.reload();
  });
  await page.waitForSelector('[data-ui="gallery"]');
});

test.afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('the design tokens and bundle are imported once, from the handoff', () => {
  const count = (needle: string): number => MAIN.split(needle).length - 1;
  expect(count("import '@design/tokens/tokens.css';")).toBe(1);
  expect(count("import '@design/components/bundle.css';")).toBe(1);
  expect(fs.existsSync(path.join(DESIGN, 'tokens/tokens.css'))).toBe(true);
  expect(fs.existsSync(path.join(DESIGN, 'components/bundle.css'))).toBe(true);
  const walk = (d: string): string[] =>
    fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      const f = path.join(d, e.name);
      return e.isDirectory() ? walk(f) : [f];
    });
  // No copy of the design system inside the app.
  for (const f of walk(path.resolve('src/renderer'))) {
    if (!/\.(ts|tsx|css)$/.test(f)) continue;
    const src = fs.readFileSync(f, 'utf8');
    expect(src, f).not.toMatch(/^\s*\.k-[a-z]/m);
    expect(src, f).not.toContain('--font-size-');
  }
});

test('Inter is bundled locally and body text is 14/20', async () => {
  const offOrigin: string[] = [];
  const origin = new URL(page.url()).origin;
  page.on('request', (r) => {
    if (r.url().startsWith('data:')) return;
    if (new URL(r.url()).origin !== origin) offOrigin.push(r.url());
  });
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  const r = await page.evaluate(async () => {
    const sans = await document.fonts.load('14px Inter');
    const mono = await document.fonts.load('13px "JetBrains Mono"');
    await document.fonts.ready;
    const cs = getComputedStyle(document.body);
    return { family: cs.fontFamily, size: cs.fontSize, lh: cs.lineHeight, sans: sans.length, mono: mono.length };
  });
  expect(r.family.startsWith('Inter')).toBe(true);
  expect(r.sans).toBeGreaterThan(0);
  expect(r.mono).toBeGreaterThan(0);
  expect(r.size).toBe('14px');
  expect(r.lh).toBe('20px');
  expect(offOrigin).toEqual([]);
});

test('theme follows the OS: dark and light both apply through data-theme (G7)', async () => {
  for (const [scheme, bg] of [['dark', 'rgb(18, 18, 18)'], ['light', 'rgb(250, 249, 247)']] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.reload();
    await page.waitForSelector('[data-ui="gallery"]');
    const r = await page.evaluate(() => ({
      theme: document.documentElement.dataset['theme'],
      bg: getComputedStyle(document.body).backgroundColor,
    }));
    expect(r).toEqual({ theme: scheme, bg });
  }
});

test('frame with empty state renders and is saved as a screenshot', async () => {
  await expect(page.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible();
  const sidebar = await page.locator('aside').boundingBox();
  expect(sidebar?.width).toBeGreaterThanOrEqual(280);
  expect(sidebar?.width).toBeLessThanOrEqual(300);
  const status = await page.locator('footer').boundingBox();
  expect(Math.round(status?.height ?? 0)).toBe(28);
  fs.mkdirSync('test-results/ui', { recursive: true });
  await page.screenshot({ path: 'test-results/ui/app-frame-empty.png' });
});

test('each primitive renders and is visible', async () => {
  await page.evaluate(() => {
    location.hash = '#ui-gallery';
    location.reload();
  });
  await page.waitForSelector('[data-ui="gallery"]');
  for (const id of [
    'input', 'navrow', 'iconbutton', 'panel', 'button-primary', 'button-secondary', 'button-ghost',
    'button-disabled', 'tooltip', 'textarea',
  ]) {
    await expect(page.locator(`[data-ui="${id}"]`), id).toBeVisible();
  }
  await expect(page.getByRole('button', { name: 'New project' })).toBeVisible();
  await expect(page.locator('[data-ui="button-disabled"]')).toBeDisabled();
  await expect(page.locator('footer')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nothing here yet' })).toBeVisible();
  const primary = await page.locator('[data-ui="button-primary"]').evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(primary).toBe('rgb(92, 45, 251)');
  await expect(page.getByRole('tooltip')).toBeHidden();
  fs.mkdirSync('test-results/ui', { recursive: true });
  await page.screenshot({ path: 'test-results/ui/primitives.png' });
});
