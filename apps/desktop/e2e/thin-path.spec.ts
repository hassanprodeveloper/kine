// Task 1.36: the slice-1 thin path end to end, driven through the UI (14 §7, PLAN "Full path with fake provider + fake claude").
// Onboarding (fake claude signed in, key `test-valid`) -> projects home -> paste script -> Approve (double click -> one scenes node)
// -> scenes extracted by fake claude `extract-5` -> Create videos (Shots node on the root canvas) -> a shot (`shot.create`) -> Generate -> Ready with a poster -> hover plays the
// proxy -> Enter opens the overlay. The provider is dropped while the take generates: nothing fails, and it completes after restore.
// The offline banner is slice 3 (3.10 / 3.22) and the tray is not in slice 1 (B rulings). Crash recovery and unknown submit are
// covered by recovery.spec.ts (1.33). Needs a KINE_TEST_MODE=1 build (base-URL override, `__kineStore`; Q-1-26).
// Windows-safe: node `.mjs` fakes through process.execPath, no signals, no POSIX paths, no sleeps (condition waits only).
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

const FAKE_PROVIDER = path.resolve('../../tooling/fake-provider/server.mjs');
const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const FFMPEG = path.resolve('resources/ffmpeg', `${process.platform}-${process.arch}`, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
const SHOT = (name: string): string => path.resolve('test-results/ui', name);
const SCRIPT = 'INT. READING ROOM - MORNING\nEsme and Bex find a paper crane on the table.\n\nINT. ARCHIVE ROOM - DUSK\nMina finds an empty drawer.\n';
const KEY = 'test-valid';

test.setTimeout(240_000);

let provider: ChildProcess;
let tlsDir: string;
let caFile: string;
let providerPort: number;
let origin: string;
/** A pass-through TCP proxy in front of the fake provider's API port: "dropping the server" = refusing connections here. */
let proxy: net.Server;
let proxyPort = 0;
let down = false;
let refused = 0;
const live = new Set<net.Socket>();
let app: ElectronApplication | undefined;
let page: Page;
let dataDir: string;
let projectsRoot: string;

function listen(server: net.Server, port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
}

test.beforeAll(async () => {
  // Kine downloads only over https (12 §7): the clip is served by a throwaway self-signed listener the engine is told to trust.
  tlsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-fake-tls-'));
  const key = path.join(tlsDir, 'key.pem');
  caFile = path.join(tlsDir, 'cert.pem');
  const ssl = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', caFile, '-days', '2', '-subj', '/CN=127.0.0.1', '-addext', 'subjectAltName=IP:127.0.0.1'], { encoding: 'utf8' });
  if (ssl.status !== 0) throw new Error(`openssl failed: ${ssl.stderr}`);
  provider = spawn(process.execPath, [FAKE_PROVIDER], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, KINE_FAKE_PROVIDER_TASK_MS: '2000', KINE_FAKE_PROVIDER_TLS_KEY: key, KINE_FAKE_PROVIDER_TLS_CERT: caFile },
  });
  providerPort = await new Promise<number>((resolve, reject) => {
    let buf = '';
    provider.stdout?.on('data', (d: Buffer) => {
      buf += d.toString();
      const m = /LISTENING (\d+)/.exec(buf);
      if (m && buf.includes('LISTENING_TLS')) resolve(Number(m[1]));
    });
    provider.once('error', reject);
    provider.once('exit', () => reject(new Error('fake provider exited early')));
  });
  origin = `http://127.0.0.1:${providerPort}`;

  proxy = net.createServer((client) => {
    if (down) {
      refused++;
      client.destroy();
      return;
    }
    const upstream = net.connect(providerPort, '127.0.0.1');
    live.add(client).add(upstream);
    const close = (): void => {
      client.destroy();
      upstream.destroy();
      live.delete(client);
      live.delete(upstream);
    };
    client.on('error', close).on('close', close);
    upstream.on('error', close).on('close', close);
    client.pipe(upstream);
    upstream.pipe(client);
  });
  await listen(proxy, 0);
  proxyPort = (proxy.address() as net.AddressInfo).port;
});

test.afterAll(() => {
  provider.removeAllListeners('exit');
  provider.kill();
  for (const s of live) s.destroy();
  proxy.close();
  fs.rmSync(tlsDir, { recursive: true, force: true });
});

/** Takes the fake provider "offline": open connections are cut and new ones refused (and counted) until `restoreProvider`. */
function dropProvider(): void {
  down = true;
  for (const s of live) s.destroy();
}
const restoreProvider = (): void => {
  down = false;
};

async function command(type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload, stream }) =>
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
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream, type, payload, sentAt: Date.now() });
      }),
    { id, type, payload, stream },
  );
}

/**
 * Brings the new Shots node into view: the canvas fits its nodes when it mounts, and panning to a new Shots node is S2-T14,
 * so the project view is shown again (the store keeps the project; nothing is closed).
 */
async function refit(): Promise<void> {
  type Store = { getState(): { ui: { projectId: string | null } }; setState(f: (s: { ui: object }) => unknown): void };
  const id = await page.evaluate(() => {
    const store = (window as unknown as { __kineStore: Store }).__kineStore;
    const current = store.getState().ui.projectId;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'home', projectId: null } }));
    return current;
  });
  await expect(page.getByTestId('root-canvas')).toHaveCount(0);
  await page.evaluate((pid) => {
    const store = (window as unknown as { __kineStore: Store }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: pid } }));
  }, id);
  await expect(page.getByTestId('shots-node')).toBeInViewport();
}

async function query(type: string, stream: string): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, stream }) =>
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
        w.kine.post({ kind: 'query', id, clientId: 'local-desktop', stream, type, payload: {} });
      }),
    { id, type, stream },
  );
}

type Store = { getState(): { app: { loaded: boolean }; ui: { projectId: string | null; overlayTakeId: string | null } } };

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'thin-'));
  projectsRoot = path.join(dataDir, 'projects');
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
  down = false;
  refused = 0;
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({
    args: ['out/main/index.js'],
    env: {
      ...env,
      KINE_USER_DATA: dataDir,
      KINE_FAKE_CLAUDE_SCENARIO: 'extract-5',
      KINE_TEST_BYTEPLUS_BASE_URL: `http://127.0.0.1:${proxyPort}/api/v3`,
      KINE_TEST_PROJECTS_ROOT: projectsRoot,
      NODE_EXTRA_CA_CERTS: caFile,
    },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: Store }).__kineStore?.getState().app.loaded === true);
});

test.afterEach(async () => {
  restoreProvider();
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('thin path: onboarding to a Ready take, hover preview and overlay, with the provider dropped mid-generation', async () => {
  await fetch(`${origin}/__scenario`, { method: 'POST', body: JSON.stringify({ create: 'ok', poll: 'ok' }) });

  // --- Onboarding (1.13 / 1.15b): the fake claude is signed in, the key is `test-valid`. -----------------------------------
  await expect(page.locator('[data-screen="onboarding"]')).toBeVisible();
  expect((await command('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  await page.getByRole('button', { name: 'Continue' }).click(); // welcome
  await expect(page.locator('[data-step="providers"]')).toBeVisible(); // CLI signed in: auto-advance
  await page.getByLabel('BytePlus API key').fill(KEY);
  await page.locator('[data-action="test-key"]').click();
  await expect(page.locator('[data-provider="byteplus"] [data-testid="key-status"]')).toHaveAttribute('data-status', 'valid');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-step="models"]')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-step="storage"]')).toBeVisible();
  await page.locator('[data-action="choose-folder"]').click();
  await expect(page.getByTestId('projects-root')).toHaveText(projectsRoot);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-step="done"]')).toBeVisible();
  await page.locator('[data-action="create-blank"]').click();
  await expect(page.locator('[data-screen="onboarding"]')).toHaveCount(0);

  // --- Projects home: the new project is listed; open it. ---------------------------------------------------------------
  await page.getByRole('tab', { name: 'Home' }).click();
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await page.getByRole('button', { name: 'Open My first film', exact: true }).click();
  const node = page.getByTestId('script-node');
  await expect(node).toBeVisible();
  const projectId = (await page.evaluate(() => (window as unknown as { __kineStore: Store }).__kineStore.getState().ui.projectId))!;
  expect(projectId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  const stream = `project:${projectId}`;

  // --- Script: paste, Approve. A double click still makes exactly one scenes node. ---------------------------------------------
  await node.getByLabel('Paste script').fill(SCRIPT);
  await node.getByRole('button', { name: 'Save script' }).click();
  await expect(page.getByTestId('script-preview')).toContainText('Esme and Bex');
  await node.getByRole('button', { name: 'Approve' }).dblclick();
  await expect(page.getByTestId('script-lock')).toBeVisible();
  const scenesNodes = async (): Promise<number> => ((await query('project.snapshot', stream)).data as { nodes: { type: string }[] }).nodes.filter((n) => n.type === 'scenes').length;
  expect(await scenesNodes()).toBe(1);

  // --- Scenes: fake claude `extract-5` yields five scenes. -------------------------------------------------------------------
  const scenesNode = page.getByTestId('scenes-node');
  await expect(scenesNode.getByTestId('scene-row').first()).toBeVisible({ timeout: 30_000 });
  await expect(scenesNode.getByTestId('scene-row')).toHaveCount(5);
  expect(await scenesNodes()).toBe(1);

  // --- Create videos -> the Shots node on the root canvas -> a shot (W22; the manual form has no design, U24). ---------------
  await scenesNode.getByTestId('scene-row').first().getByRole('button', { name: 'Create videos' }).click();
  const shots = page.getByTestId('shots-node');
  await expect(shots).toHaveCount(1);
  const sceneId = ((await query('project.snapshot', stream)).data as { scenes: { id: string }[] }).scenes[0]!.id;
  expect((await command('shot.create', { sceneId, prompt: 'A paper crane lands on the table.', durationSec: 4 }, stream)).ok).toBe(true);
  const card = shots.getByTestId('generation-card');
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId('card-badge')).toHaveText('Not generated');

  // --- Generate against the fake provider; drop it once the job exists. -------------------------------------------------------
  expect((await command('card.generate', { cardId: await card.getAttribute('data-card-id') }, stream)).ok).toBe(true);
  await expect(card).toHaveAttribute('data-state', 'generating', { timeout: 20_000 });
  dropProvider();
  // Kine's first poll (~30 s) now reaches a dead server: wait until it has tried, then check nothing failed.
  await expect.poll(() => refused, { timeout: 90_000 }).toBeGreaterThan(0);
  await expect(card).toHaveAttribute('data-state', 'generating');
  await expect(card.getByRole('button', { name: 'Retry' })).toHaveCount(0);
  await page.screenshot({ path: SHOT('thin-path-offline.png') });
  restoreProvider();

  // --- Completion after restore: Ready with a poster. ------------------------------------------------------------------------
  await expect(card).toHaveAttribute('data-state', 'ready', { timeout: 120_000 });
  await expect(card.getByTestId('card-badge')).toHaveText('Ready');
  if (fs.existsSync(FFMPEG)) {
    const poster = card.locator('img');
    await expect(poster).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => poster.evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  } else {
    test.info().annotations.push({ type: 'skipped', description: `poster assertion: ${FFMPEG} not provisioned` });
  }

  // --- Hover plays the proxy. The pointer is parked first (e2e lesson from 1.31), then moved onto the card. -------------------
  await refit();
  await expect(card).toHaveAttribute('data-state', 'ready');
  await page.mouse.move(1, 1);
  await expect(card.locator('video')).toHaveCount(0);
  await card.hover();
  const video = card.locator('video');
  await expect(video).toHaveCount(1, { timeout: 5_000 });
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0), { timeout: 10_000 }).toBe(true);
  await page.screenshot({ path: SHOT('thin-path-hover.png') });
  await page.mouse.move(1, 1);
  await expect(video).toHaveCount(0);

  // --- Enter on the focused card opens the overlay; Esc closes it. ----------------------------------------------------------
  await card.focus();
  await page.keyboard.press('Enter');
  const overlay = page.getByTestId('take-overlay');
  await expect(overlay).toBeVisible();
  await expect(overlay.getByTestId('provider-job-id')).not.toHaveText('');
  await page.screenshot({ path: SHOT('thin-path-overlay.png') });
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
});
