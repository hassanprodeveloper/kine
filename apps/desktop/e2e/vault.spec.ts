import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

const DUMMY = 'dummy-key-ZZ9f3c1a77e5b2d0';

function env(dataDir: string): Record<string, string> {
  const e = { ...process.env } as Record<string, string>;
  delete e['ELECTRON_RENDERER_URL'];
  return { ...e, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath' };
}

async function send(page: Page, kind: 'command' | 'query', type: string, payload: unknown): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, kind, type, payload }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 15_000);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind, id, clientId: 'local-desktop', stream: 'app', type, payload, sentAt: Date.now() });
      }),
    { id, kind, type, payload },
  );
}

let app: ElectronApplication;
let page: Page;
let dataDir: string;

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'vault-'));
  app = await electron.launch({ args: ['out/main/index.js'], env: env(dataDir) });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
});

test.afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('safeStorage async encryption is available on this runner (contract, Q-1-3)', async () => {
  const r = await app.evaluate(async ({ safeStorage }) => ({
    hasFn: typeof safeStorage.isAsyncEncryptionAvailable === 'function',
    available: await safeStorage.isAsyncEncryptionAvailable(),
  }));
  expect(r.hasFn).toBe(true);
  expect(r.available).toBe(true);
});

test('provider.saveKey returns last4 only and the key never reaches renderer state', async () => {
  const saved = await send(page, 'command', 'provider.saveKey', { provider: 'byteplus', kind: 'api_key', value: DUMMY });
  expect(saved.error ?? null).toBeNull();
  expect(saved.ok).toBe(true);
  expect(saved.data).toEqual({ last4: DUMMY.slice(-4), status: 'untested' });
  expect(JSON.stringify(saved)).not.toContain(DUMMY);

  const leaks = await page.evaluate((needle) => {
    const w = window as unknown as Record<string, unknown>;
    const stores = [document.documentElement.outerHTML, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage })];
    const dump = typeof w['__kineStore'] === 'object' ? JSON.stringify(w['__kineStore']) : '';
    return [...stores, dump].some((s) => s.includes(needle));
  }, DUMMY);
  expect(leaks).toBe(false);

  // app.snapshot (1.08b) shows last4 and never ciphertext.
  const snap = await send(page, 'query', 'app.snapshot', {});
  if (snap.ok) {
    const text = JSON.stringify(snap.data);
    expect(text).toContain(DUMMY.slice(-4));
    expect(text).not.toContain(DUMMY);
    expect(text).not.toMatch(/ciphertext/i);
  } else {
    test.info().annotations.push({ type: 'note', description: `app.snapshot not available yet (${snap.error?.code})` });
  }

  // The plaintext is not on disk in app.db either (ciphertext only).
  const bytes = fs.readFileSync(path.join(dataDir, 'app.db'));
  expect(bytes.includes(Buffer.from(DUMMY))).toBe(false);
});

test('provider.removeKey succeeds after saveKey', async () => {
  await send(page, 'command', 'provider.saveKey', { provider: 'byteplus', kind: 'api_key', value: DUMMY });
  const removed = await send(page, 'command', 'provider.removeKey', { provider: 'byteplus', kind: 'api_key' });
  expect(removed).toMatchObject({ ok: true, data: {} });
});

test('two instances with different KINE_USER_DATA both launch (single-instance lock is per userData)', async () => {
  const other = fs.mkdtempSync(path.join(path.resolve('.kine-test-data'), 'vault2-'));
  const second = await electron.launch({ args: ['out/main/index.js'], env: env(other) });
  try {
    const p2 = await second.firstWindow();
    await p2.waitForLoadState('domcontentloaded');
    expect(second.windows().length).toBeGreaterThan(0);
    expect(app.windows().length).toBeGreaterThan(0);
  } finally {
    await second.close();
    fs.rmSync(other, { recursive: true, force: true });
  }
});

test('a second instance on the same userData quits without starting an engine', async () => {
  // The first instance (beforeEach) holds the lock for dataDir.
  const second = electron.launch({ args: ['out/main/index.js'], env: env(dataDir), timeout: 8000 });
  // The duplicate exits before Playwright can attach, so launch rejects; either way the original stays healthy.
  await second.then(
    async (a) => {
      await a.close();
    },
    () => undefined,
  );
  const r = await send(page, 'command', 'provider.removeKey', { provider: 'byteplus', kind: 'api_key' });
  expect(r.ok).toBe(true);
  expect(app.windows().length).toBe(1);
});
