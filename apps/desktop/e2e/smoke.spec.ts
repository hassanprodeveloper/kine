import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';

const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' app-media: data: blob:; media-src 'self' app-media: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";
const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

function cleanEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  return env;
}

let app: ElectronApplication;
let page: Page;
let dataDir: string;

test.beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-e2e-'));
  app = await electron.launch({
    args: ['out/main/index.js'],
    env: { ...cleanEnv(), KINE_USER_DATA: dataDir },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
});

test.afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('opens one window showing first-run onboarding at app://kine/index.html', async () => {
  expect(app.windows().length).toBe(1);
  // Hidden-test-window rule: test builds never show or focus the window.
  const visible = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.isVisible()));
  expect(visible).toEqual([false]);
  await expect(page.locator('h1')).toHaveText('Welcome to Kine');
  expect(page.url()).toBe('app://kine/index.html');
});

test('logo image loads under the CSP and favicon is served', async () => {
  await expect
    .poll(() => page.evaluate(() => document.querySelector<HTMLImageElement>('[data-step="welcome"] img')?.naturalWidth ?? 0))
    .toBeGreaterThan(0);
  const favicon = await app.evaluate(async ({ net }) => (await net.fetch('app://kine/favicon.svg')).status);
  expect(favicon).toBe(200);
  const win = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  expect(win).toBe(1);
});

test('KINE_USER_DATA overrides userData', async () => {
  const p = await app.evaluate(({ app: a }) => a.getPath('userData'));
  expect(fs.realpathSync(p)).toBe(fs.realpathSync(dataDir));
});

test('renderer has no node globals', async () => {
  const r = await page.evaluate(() => [typeof require, typeof process, typeof module]);
  expect(r).toEqual(['undefined', 'undefined', 'undefined']);
});

test('CSP meta, header, and enforcement', async () => {
  const meta = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(norm(meta)).toBe(CSP);

  const header = await app.evaluate(async ({ net }) => {
    const res = await net.fetch('app://kine/index.html');
    return res.headers.get('content-security-policy');
  });
  expect(norm(header)).toBe(CSP);

  const result = await page.evaluate(
    () =>
      new Promise<{ ran: boolean; violated: boolean }>((resolve) => {
        let violated = false;
        document.addEventListener('securitypolicyviolation', () => {
          violated = true;
        });
        (window as unknown as { __ran?: boolean }).__ran = false;
        const s = document.createElement('script');
        s.textContent = 'window.__ran = true';
        document.body.appendChild(s);
        setTimeout(() => {
          resolve({ ran: (window as unknown as { __ran?: boolean }).__ran === true, violated });
        }, 300);
      }),
  );
  expect(result).toEqual({ ran: false, violated: true });
});

test('path escape returns 404', async () => {
  const statuses = await app.evaluate(async ({ net }) => {
    const urls = ['app://kine/../../etc/hosts', 'app://kine/..%2f..%2fetc/hosts', 'app://kine/missing.js'];
    return Promise.all(urls.map(async (u) => (await net.fetch(u)).status));
  });
  expect(statuses).toEqual([404, 404, 404]);
});

test('window.open is denied', async () => {
  const r = await page.evaluate(() => window.open('https://example.com') === null);
  expect(r).toBe(true);
  expect(app.windows().length).toBe(1);
});

test('navigation off-origin is prevented', async () => {
  await page.evaluate(() => {
    location.href = 'https://example.com';
  });
  await page.waitForTimeout(500);
  expect(page.url()).toBe('app://kine/index.html');
});

test('preload loads without error', async () => {
  const errors = await app.evaluate(async ({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0]!;
    const seen: string[] = [];
    win.webContents.on('preload-error', (_e, preloadPath, err) => {
      seen.push(`${preloadPath}: ${err.message}`);
    });
    await new Promise<void>((resolve) => {
      win.webContents.once('did-finish-load', () => resolve());
      win.webContents.reload();
    });
    return seen;
  });
  expect(errors).toEqual([]);
});
