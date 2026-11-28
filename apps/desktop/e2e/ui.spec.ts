import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';

const TOKENS = fs.readFileSync(path.resolve('src/renderer/styles/tokens.css'), 'utf8');
// 13 §14.1 verbatim (compared case-insensitively, whitespace-normalised).
const EXPECTED: Record<string, string> = {
  '--bg-app': '#1C1D1C', '--bg-statusbar': '#1D1D1D', '--bg-input': '#222322', '--bg-sidebar': '#2E2E2E',
  '--bg-topbar': '#323332', '--bg-hover': '#353635', '--bg-elevated': '#424242', '--border-subtle': '#333434',
  '--divider': '#202221', '--text-primary': '#EBEBEC', '--text-strong': '#F1F1F1', '--text-secondary': '#A0A0A0',
  '--text-muted': '#929292', '--accent': '#5C2DFB', '--accent-soft': '#D3C8FF', '--success': '#55B881',
  '--warning': '#E0A84F', '--danger': '#E5574F', '--on-accent': '#FFFFFF',
  '--radius-sm': '6px', '--radius-md': '8px', '--radius-lg': '12px', '--radius-pill': '999px',
  '--space-1': '4px', '--space-2': '8px', '--space-3': '12px', '--space-4': '16px', '--space-5': '24px', '--space-6': '32px',
  '--font-sans': '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
  '--font-mono': 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};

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
});

test.afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('every 13 §14.1 token is defined exactly once with its spec value', () => {
  const norm = (v: string): string => v.replace(/'/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();
  for (const [t, value] of Object.entries(EXPECTED)) {
    const lines = TOKENS.split('\n').filter((l) => l.trim().startsWith(`${t}:`));
    expect(lines.length, t).toBe(1);
    const got = lines[0]!.trim().slice(t.length + 1).replace(/;\s*$/, '');
    expect(norm(got), t).toBe(norm(value));
  }
  expect(TOKENS).not.toMatch(/prefers-color-scheme/);
});

test('dark scheme: body background, color-scheme, no light-theme handling', async () => {
  await expect(page.locator('h1')).toHaveText('Kine');
  const r = await page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    scheme: getComputedStyle(document.documentElement).colorScheme,
  }));
  expect(r.bg).toBe('rgb(28, 29, 28)');
  expect(r.scheme).toBe('dark');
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
