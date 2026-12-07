// V15-T12: per-provider thin path against the fake provider server (14 §7 "Each additional provider thin path", PLAN 9.14).
// Every provider Kine lists: save key -> test key -> pick a model. Generation -> take downloaded -> thumbnail only where a
// `ModelAdapter` exists (Q-V13-3, Q-V15-3): BytePlus Seedance. Seedream has an adapter but no card path the UI drives yet, so it stops at the pick.
// The others (OpenAI, Gemini, Kling, MiniMax) have clients only: key test only. Needs a KINE_TEST_MODE=1 build (each provider module
// honours KINE_TEST_<ID>_BASE_URL only then). Only fake endpoints: the last test greps this file for real provider hosts.
// Written and typechecked; run in CI only (owner rule: e2e skipped locally).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

const FAKE_PROVIDER = path.resolve('../../tooling/fake-provider/server.mjs');
const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const KEY = 'test-valid-abcd1234';
const SCRIPT = 'INT. READING ROOM - MORNING\nEsme and Bex find a paper crane on the table.\n';

/** provider id -> the env var that points its client at the fake, and the path prefix the fake serves it under (server.mjs). */
const KEY_ONLY = [
  { id: 'openai', env: 'KINE_TEST_OPENAI_BASE_URL', prefix: '/openai/v1' },
  { id: 'google', env: 'KINE_TEST_GOOGLE_BASE_URL', prefix: '/google/v1beta' },
  { id: 'kling', env: 'KINE_TEST_KLING_BASE_URL', prefix: '/kling' },
  { id: 'minimax', env: 'KINE_TEST_MINIMAX_BASE_URL', prefix: '/minimax' },
] as const;

test.setTimeout(180_000);

let provider: ChildProcess;
let tlsDir: string;
let caFile: string;
let origin: string;
let app: ElectronApplication | undefined;
let page: Page;
let dataDir: string;

test.beforeAll(async () => {
  tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-fake-tls-'));
  const key = path.join(tlsDir, 'key.pem');
  caFile = path.join(tlsDir, 'cert.pem');
  const ssl = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', caFile, '-days', '2', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { encoding: 'utf8' });
  if (ssl.status !== 0) throw new Error(`openssl failed: ${ssl.stderr}`);
  provider = spawn(process.execPath, [FAKE_PROVIDER], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, KINE_FAKE_PROVIDER_TASK_MS: '1500', KINE_FAKE_PROVIDER_TLS_KEY: key, KINE_FAKE_PROVIDER_TLS_CERT: caFile },
  });
  const port = await new Promise<number>((resolve, reject) => {
    let buf = '';
    provider.stdout?.on('data', (d: Buffer) => {
      buf += d.toString();
      const m = /LISTENING (\d+)/.exec(buf);
      if (m && buf.includes('LISTENING_TLS')) resolve(Number(m[1]));
    });
    provider.once('error', reject);
    provider.once('exit', () => reject(new Error('fake provider exited early')));
  });
  origin = `http://127.0.0.1:${port}`;
});

test.afterAll(() => {
  provider.removeAllListeners('exit');
  provider.kill();
  fs.rmSync(tlsDir, { recursive: true, force: true });
});

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'prov-'));
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({
    args: ['out/main/index.js'],
    env: {
      ...env,
      KINE_USER_DATA: dataDir,
      KINE_FAKE_CLAUDE_SCENARIO: 'extract-5',
      KINE_TEST_BYTEPLUS_BASE_URL: `${origin}/api/v3`,
      ...Object.fromEntries(KEY_ONLY.map((p) => [p.env, `${origin}${p.prefix}`])),
      NODE_EXTRA_CA_CERTS: caFile,
    },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function call(type: string, payload: unknown, stream = 'app', kind: 'command' | 'query' = 'command'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload, stream, kind }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 20_000);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind, id, clientId: 'local-desktop', stream, type, payload, sentAt: Date.now() });
      }),
    { id, type, payload, stream, kind },
  );
}

/** Save the key, test it (saved key), and assert the result says valid. The key never comes back in any result. */
async function saveAndTest(providerId: string, value: string): Promise<void> {
  const saved = await call('provider.saveKey', { provider: providerId, kind: 'api_key', value });
  expect(saved.ok, JSON.stringify(saved.error)).toBe(true);
  expect(JSON.stringify(saved)).not.toContain(value);
  const tested = await call('provider.testKey', { provider: providerId });
  expect(tested.ok, JSON.stringify(tested.error)).toBe(true);
  expect((tested.data as { status: string }).status).toBe('valid');
}

for (const p of KEY_ONLY) {
  test(`${p.id}: save key, test key against the fake (no ModelAdapter yet: key test only)`, async () => {
    // A rejected key is reported invalid before the valid one is saved (the fake answers 401, Gemini 400).
    expect((await call('provider.saveKey', { provider: p.id, kind: 'api_key', value: 'not-a-valid-key-0000' })).ok).toBe(true);
    expect(((await call('provider.testKey', { provider: p.id })).data as { status: string }).status).toBe('invalid');
    await saveAndTest(p.id, KEY);
  });
}

test('byteplus: key, model pick, Seedance card generates, take downloaded, thumbnail shown', async () => {
  await fetch(`${origin}/__scenario`, { method: 'POST', body: JSON.stringify({ create: 'ok', poll: 'ok' }) });
  expect((await call('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  await saveAndTest('byteplus', KEY);
  expect((await call('settings.update', { patch: { defaults: { videoModel: 'seedance-2.5' } } })).ok).toBe(true);

  const created = await call('project.create', { name: 'Provider Film', root: path.join(dataDir, 'projects') });
  expect(created.ok, JSON.stringify(created.error)).toBe(true);
  const projectId = (created.data as { id: string }).id;
  expect((await call('project.open', { id: projectId })).ok).toBe(true);
  const stream = `project:${projectId}`;
  const pasted = await call('script.paste', { text: SCRIPT }, stream);
  expect((await call('script.approve', { versionId: (pasted.data as { versionId: string }).versionId }, stream)).ok).toBe(true);
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, projectId);

  const row = page.getByTestId('scene-row').first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole('button', { name: 'Create videos' }).click();
  const shots = page.getByTestId('shots-node');
  await expect(shots).toHaveCount(1);
  const sceneId = ((await call('project.snapshot', {}, stream, 'query')).data as { scenes: { id: string }[] }).scenes[0]!.id;
  expect((await call('shot.create', { sceneId, prompt: 'A paper crane lands on the table.', durationSec: 4 }, stream)).ok).toBe(true);
  const card = shots.getByTestId('generation-card');
  await expect(card).toHaveCount(1);
  expect((await call('card.generate', { cardId: await card.getAttribute('data-card-id') }, stream)).ok).toBe(true);
  await expect(card).toHaveAttribute('data-state', 'ready', { timeout: 120_000 }); // the take was downloaded and registered
  const thumb = card.locator('img');
  await expect(thumb).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => thumb.evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
});

test('this spec names no real provider host', () => {
  const src = fs.readFileSync(path.resolve('e2e/providers.spec.ts'), 'utf8');
  // Host names are assembled from fragments so this list is not itself a hit.
  const hosts = [['api', 'openai', 'com'], ['generativelanguage', 'googleapis', 'com'], ['klingai', 'com'], ['api', 'minimax', 'io'], ['byteplusapi', 'com'], ['volces', 'com']].map((p) => p.join('.'));
  for (const h of hosts) expect(src, h).not.toContain(h);
  expect(src.match(/https?:\/\/(?!127\.0\.0\.1)[a-z]/g) ?? []).toEqual([]);
});
