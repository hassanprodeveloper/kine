import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { countPortResets, kineQuery } from './helpers/kine-page';

function cleanEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  return env;
}

let app: ElectronApplication;
let page: Page;
let dataDir: string;

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'engine-'));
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

test('window.kine exposes exactly post / onMessage / onPortReset', async () => {
  const shape = await page.evaluate(() => {
    const k = (window as unknown as { kine: Record<string, unknown> }).kine;
    return { keys: Object.keys(k).sort(), types: Object.values(k).map((v) => typeof v) };
  });
  expect(shape.keys).toEqual(['onMessage', 'onPortReset', 'post']);
  expect(shape.types).toEqual(['function', 'function', 'function']);
});

test('app.ping is answered by the engine within 5 s', async () => {
  const r = await kineQuery(page, 'app.ping', {}, 5000);
  expect(r.ok).toBe(true);
  expect(r.data).toMatchObject({ pong: true, at: expect.any(Number) });
});

test('an invalid query payload comes back as invalid_request', async () => {
  const r = await kineQuery(page, 'app.ping', { junk: true }, 5000);
  expect(r.ok).toBe(false);
  expect(r.error?.code).toBe('invalid_request');
});

test('killing the engine fires onPortReset, restarts it and a new ping succeeds', async () => {
  const first = await kineQuery(page, 'app.ping', {}, 5000);
  expect(first.ok).toBe(true);
  const resets = await countPortResets(page);
  const pidBefore = await app.evaluate(
    () => (globalThis as unknown as { __kineTest: { enginePid(): number | undefined } }).__kineTest.enginePid(),
  );
  expect(pidBefore).toBeGreaterThan(0);

  await app.evaluate(() =>
    (globalThis as unknown as { __kineTest: { killEngine(): void } }).__kineTest.killEngine(),
  );

  await expect.poll(resets, { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
  const after = await kineQuery(page, 'app.ping', {}, 10_000);
  expect(after.ok).toBe(true);
  const pidAfter = await app.evaluate(
    () => (globalThis as unknown as { __kineTest: { enginePid(): number | undefined } }).__kineTest.enginePid(),
  );
  expect(pidAfter).toBeGreaterThan(0);
  expect(pidAfter).not.toBe(pidBefore);
});

test('the renderer cannot reach __kineTest or node globals', async () => {
  const r = await page.evaluate(() => [typeof (globalThis as { __kineTest?: unknown }).__kineTest, typeof require]);
  expect(r).toEqual(['undefined', 'undefined']);
});
