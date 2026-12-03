// Task 1.31: the shot card against the local fake provider (14 §7) and the fake `claude`. Needs a KINE_TEST_MODE=1 build
// (base-URL override, `__kineStore`, render counter). A fresh submit is first polled after ~30 s (07 §3): the long test waits for it.
// The poster needs the bundled ffmpeg (`tooling/ffmpeg/provision.sh`); without it that one assertion is skipped visibly.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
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
const KEY = 'test-valid-abcd1234';

test.setTimeout(150_000);

let provider: ChildProcess;
let tlsDir: string;
let caFile: string;
let baseUrl: string;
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
    env: { ...process.env, KINE_FAKE_PROVIDER_TASK_MS: '2000', KINE_FAKE_PROVIDER_TLS_KEY: key, KINE_FAKE_PROVIDER_TLS_CERT: caFile },
  });
  baseUrl = await new Promise<string>((resolve, reject) => {
    let buf = '';
    provider.stdout?.on('data', (d: Buffer) => {
      buf += d.toString();
      const m = /LISTENING (\d+)/.exec(buf);
      if (m && buf.includes('LISTENING_TLS')) resolve(`http://127.0.0.1:${m[1]}/api/v3`);
    });
    provider.once('error', reject);
    provider.once('exit', () => reject(new Error('fake provider exited early')));
  });
  origin = new URL(baseUrl).origin;
});

test.afterAll(() => {
  provider.removeAllListeners('exit');
  provider.kill();
  fs.rmSync(tlsDir, { recursive: true, force: true });
});

async function scenario(s: { create?: string; poll?: string }): Promise<void> {
  await fetch(`${origin}/__scenario`, { method: 'POST', body: JSON.stringify(s) });
}

async function call(type: string, payload: unknown, stream = 'app', kind: 'command' | 'query' = 'command'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, kind, type, payload, stream }) =>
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
        w.kine.post({ kind, id, clientId: 'local-desktop', stream, type, payload, ...(kind === 'command' ? { sentAt: Date.now() } : {}) });
      }),
    { id, kind, type, payload, stream },
  );
}

async function launch(): Promise<void> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({
    args: ['out/main/index.js'],
    env: { ...env, KINE_USER_DATA: dataDir, KINE_TEST_BYTEPLUS_BASE_URL: baseUrl, NODE_EXTRA_CA_CERTS: caFile },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
}

/** An approved project (fake `claude` extracts the scenes), a valid BytePlus key and a default video model; the project screen shown. */
async function approvedProject(): Promise<string> {
  expect((await call('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  expect((await call('provider.saveKey', { provider: 'byteplus', kind: 'api_key', value: KEY })).ok).toBe(true);
  expect((await call('settings.update', { patch: { defaults: { videoModel: 'seedance-2.5' } } })).ok).toBe(true);
  const created = await call('project.create', { name: 'Card Film', root: path.join(dataDir, 'projects') });
  expect(created.ok, JSON.stringify(created.error)).toBe(true);
  const projectId = (created.data as { id: string }).id;
  expect((await call('project.open', { id: projectId })).ok).toBe(true);
  const stream = `project:${projectId}`;
  const pasted = await call('script.paste', { text: SCRIPT }, stream);
  expect(pasted.ok).toBe(true);
  expect((await call('script.approve', { versionId: (pasted.data as { versionId: string }).versionId }, stream)).ok).toBe(true);
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, projectId);
  return projectId;
}

/** Create videos on the first scene: its Shots node appears on the root canvas (W22). Returns the scene id. */
async function createVideos(projectId: string): Promise<string> {
  const row = page.getByTestId('scene-row').first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole('button', { name: 'Create videos' }).click();
  await expect(page.getByTestId('shots-node')).toHaveCount(1);
  const snap = await call('project.snapshot', {}, `project:${projectId}`, 'query');
  return (snap.data as { scenes: { id: string }[] }).scenes[0]!.id;
}

/** One shot made with `shot.create` (the manual form has no design, U24); its card in the Shots node. */
async function oneShot(projectId: string): Promise<void> {
  const sceneId = await createVideos(projectId);
  const made = await call('shot.create', { sceneId, prompt: 'A paper crane lands on the table.', durationSec: 4 }, `project:${projectId}`);
  expect(made.ok, JSON.stringify(made.error)).toBe(true);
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

/** Generate on a card (`card.generate`, what the card's Generate runs). */
async function generate(projectId: string): Promise<void> {
  const cardId = await page.getByTestId('shots-node').getByTestId('generation-card').getAttribute('data-card-id');
  expect((await call('card.generate', { cardId }, `project:${projectId}`)).ok).toBe(true);
}

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'card-'));
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
  await scenario({ create: 'ok', poll: 'ok' });
  await launch();
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('Generate: Failed with Retry, then Submitted, Generating with a ticking clock, Ready with a poster; hover plays the muted proxy', async () => {
  const projectId = await approvedProject();
  await oneShot(projectId);
  const card = page.getByTestId('shots-node').getByTestId('generation-card');
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId('card-badge')).toHaveText('Not generated');

  // A definitive 401 on create: Failed with its reason and a Retry button.
  await scenario({ create: 'fail-401' });
  await generate(projectId);
  await expect(card).toHaveAttribute('data-state', 'failed', { timeout: 20_000 });
  await expect(card.getByTestId('card-badge')).toHaveText('Failed');
  await expect(card).toHaveClass(/\bk-vcard--failed\b/);
  await expect(card.getByTestId('card-note')).toHaveText(/\S/); // the one-line provider reason
  await expect(card.getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.screenshot({ path: SHOT('shot-card-failed.png') });

  // Retry as is, with the provider fixed: the attempt moves on to Generating with a ticking clock, then Ready.
  await scenario({ create: 'ok' });
  await card.getByRole('button', { name: 'Retry' }).click();
  await expect(card).toHaveAttribute('data-state', /^(submitting|generating)$/, { timeout: 20_000 });
  await expect(card.getByTestId('card-badge')).toHaveText(/^(Submitting|Generating)$/);
  await expect(card).toHaveAttribute('data-state', 'generating', { timeout: 20_000 });
  await expect(card.getByTestId('card-badge')).toHaveText('Generating');
  await expect(card.getByTestId('card-badge').locator('svg.k-spin')).toHaveCount(1); // the turning loader replaced the pulse
  const tick = async (): Promise<string> => (await card.getByTestId('card-elapsed').textContent()) ?? '';
  const first = await tick();
  expect(first).toMatch(/^00:0\d$/);
  await expect.poll(tick, { timeout: 5_000 }).not.toBe(first);
  await page.screenshot({ path: SHOT('shot-card-generating.png') });

  await expect(card).toHaveAttribute('data-state', 'ready', { timeout: 90_000 });
  await expect(card.getByTestId('card-badge')).toHaveText('Ready');
  if (fs.existsSync(FFMPEG)) {
    const poster = card.locator('img');
    await expect(poster).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => poster.evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await poster.getAttribute('src')).toMatch(/^app-media:\/\/p\/[^/]+\/[^/?]+\?v=poster$/);
  } else {
    test.info().annotations.push({ type: 'skipped', description: `poster assertion: ${FFMPEG} not provisioned` });
  }
  await page.screenshot({ path: SHOT('shot-card-ready.png') });

  // Hover for more than 250 ms: the muted proxy plays; leaving stops it.
  await refit();
  await expect(card).toHaveAttribute('data-state', 'ready');
  await expect(card.locator('video')).toHaveCount(0);
  await card.hover();
  const video = card.locator('video');
  await expect(video).toHaveCount(1, { timeout: 5_000 });
  expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
  expect(await video.getAttribute('preload')).toBe('none');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0), { timeout: 10_000 }).toBe(true);
  await page.screenshot({ path: SHOT('shot-card-hover.png') });
  await page.mouse.move(0, 0);
  await expect(video).toHaveCount(0);

  // Double-click opens the overlay for the current take (Q-1-119; 1.32 renders it).
  await card.dblclick();
  const overlay = await page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { overlayTakeId: string | null } } } }).__kineStore.getState().ui.overlayTakeId);
  expect(overlay).not.toBeNull();
});

/** Ready cards in the scene's Shots node, written to the store the way event patches land (one new object per changed id). */
async function seedReadyCards(scene: string, n: number): Promise<string[]> {
  return page.evaluate(({ scene, count }) => {
    type Store = { setState(f: (s: { entities: Record<string, Record<string, unknown>> }) => unknown): void };
    const store = (window as unknown as { __kineStore: Store }).__kineStore;
    const shots: Record<string, unknown> = {};
    const cards: Record<string, unknown> = {};
    const takes: Record<string, unknown> = {};
    const attempts: Record<string, unknown> = {};
    const ids: string[] = [];
    for (let i = 0; i < count; i++) {
      shots[`seed-s${i}`] = { id: `seed-s${i}`, scene_id: scene, order_key: `z${i}`, folder_name: `SH0${i + 1}`, prompt_override: 'p', duration_sec: 4 };
      cards[`seed-c${i}`] = { id: `seed-c${i}`, node_id: `seed-n${i}`, kind: 'shot_video', shot_id: `seed-s${i}`, current_take_id: `seed-t${i}`, selected_take_id: null, take_count: 1 };
      takes[`seed-t${i}`] = { id: `seed-t${i}`, card_id: `seed-c${i}`, status: 'ready', output_asset_id: `seed-a${i}` };
      attempts[`seed-at${i}`] = { id: `seed-at${i}`, take_id: `seed-t${i}`, number: 1, state: 'ready' };
      ids.push(`seed-c${i}`);
    }
    store.setState((s) => ({
      entities: {
        ...s.entities,
        shots: { ...s.entities['shots'], ...shots },
        cards: { ...s.entities['cards'], ...cards },
        takes: { ...s.entities['takes'], ...takes },
        attempts: { ...s.entities['attempts'], ...attempts },
      },
    }));
    return ids;
  }, { scene, count: n });
}

test('at most 4 players with 5 hovered cards, and one attempt update re-renders exactly one card', async () => {
  const projectId = await approvedProject();
  await seedReadyCards(await createVideos(projectId), 5);
  const cards = page.getByTestId('generation-card');
  await expect(cards).toHaveCount(5);
  await expect(cards.first()).toHaveAttribute('data-state', 'ready');

  // The real pointer still rests where the last click left it, which can be over a seeded card and would hover it for real
  // (root cause of a flake: that card then held the oldest slot). Park it over the sidebar first, and hold no video.
  await page.mouse.move(1, 1);
  await expect(page.locator('video')).toHaveCount(0);

  // One pointer cannot rest on five cards, so the enter events are dispatched without a leave in between. Each card is
  // waited for before the next is hovered, so the slot order is exactly 0..4.
  const byId = (i: number) => page.locator(`[data-card-id="seed-c${i}"]`);
  for (let i = 0; i < 4; i++) {
    await byId(i).dispatchEvent('mouseover');
    await expect(byId(i).locator('video')).toHaveCount(1);
  }
  await expect(page.locator('video')).toHaveCount(4);
  await byId(4).dispatchEvent('mouseover');
  await expect(byId(4).locator('video')).toHaveCount(1);
  // Five hovered, four players: the least recently used one (the first hovered) lost its player.
  await expect(byId(0).locator('video')).toHaveCount(0);
  await expect(page.locator('video')).toHaveCount(4);
  await page.screenshot({ path: SHOT('shot-card-player-cap.png') });
  for (let i = 0; i < 5; i++) await byId(i).dispatchEvent('mouseout');
  await expect(page.locator('video')).toHaveCount(0);

  // One attempt update (as an `attempt.updated` patch lands: a new object for that id only).
  const counts = () => page.evaluate(() => ({ ...((globalThis as { __kineRenders?: Record<string, number> }).__kineRenders ?? {}) }));
  const before = await counts();
  await page.evaluate(() => {
    type Store = { setState(f: (s: { entities: Record<string, Record<string, unknown>> }) => unknown): void };
    (window as unknown as { __kineStore: Store }).__kineStore.setState((s) => ({
      entities: { ...s.entities, attempts: { ...s.entities['attempts'], 'seed-at2': { ...(s.entities['attempts']!['seed-at2'] as object), state: 'generating', submitted_at: Date.now() } } },
    }));
  });
  await expect(cards.nth(2)).toHaveAttribute('data-state', 'generating');
  const after = await counts();
  const delta = Object.fromEntries(Object.keys({ ...before, ...after }).map((k) => [k, (after[k] ?? 0) - (before[k] ?? 0)]).filter(([, d]) => d !== 0));
  expect(delta).toEqual({ 'seed-c2': 1 });
});

test('Needs check: Resubmit asks to confirm ("This may charge twice"), Cancel backs out, Abandon ends the attempt Failed', async () => {
  const projectId = await approvedProject();
  await oneShot(projectId);
  const card = page.getByTestId('shots-node').getByTestId('generation-card');
  await expect(card).toBeVisible();

  // The create call may have reached the provider (socket dropped after send): the attempt is `unknown`, never auto-resubmitted (DL-29).
  await scenario({ create: 'drop-after-send' });
  await generate(projectId);
  await expect(card).toHaveAttribute('data-state', 'unknown', { timeout: 20_000 });
  await expect(card.getByTestId('card-badge')).toHaveText('Unknown');
  await expect(card.getByTestId('card-note')).toHaveText('Submit not confirmed. Check status.');
  await expect(card.getByRole('button', { name: 'Resubmit' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Abandon' })).toBeVisible();
  await page.screenshot({ path: SHOT('shot-card-needs-check.png') });

  await card.getByRole('button', { name: 'Resubmit' }).click();
  const confirm = card.getByTestId('confirm-resubmit');
  await expect(confirm).toContainText('This may charge twice');
  await page.screenshot({ path: SHOT('shot-card-confirm-resubmit.png') });
  await confirm.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(card).toHaveAttribute('data-state', 'unknown');

  // Buttons never open the overlay.
  await card.getByRole('button', { name: 'Resubmit' }).dispatchEvent('dblclick');
  expect(await page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { overlayTakeId: string | null } } } }).__kineStore.getState().ui.overlayTakeId)).toBeNull();

  await card.getByRole('button', { name: 'Abandon' }).click();
  await expect(card).toHaveAttribute('data-state', 'failed', { timeout: 15_000 });
  await expect(card.getByRole('button', { name: 'Retry' })).toBeVisible();
});

test('a card that turns ready under the resting pointer plays on the next pointer move (no fresh enter needed)', async () => {
  const projectId = await approvedProject();
  const scene = await createVideos(projectId);
  await refit();
  await seedReadyCards(scene, 1);
  const card = page.locator('[data-card-id="seed-c0"]');
  const setAttempt = (state: string) =>
    page.evaluate((st) => {
      type Store = { setState(f: (s: { entities: Record<string, Record<string, unknown>> }) => unknown): void };
      (window as unknown as { __kineStore: Store }).__kineStore.setState((s) => ({
        entities: { ...s.entities, attempts: { ...s.entities['attempts'], 'seed-at0': { ...(s.entities['attempts']!['seed-at0'] as object), state: st } } },
      }));
    }, state);
  await setAttempt('generating');
  await expect(card).toHaveAttribute('data-state', 'generating');

  // The pointer rests on the card while it is still generating: a real enter, but nothing can play yet. The card is not at
  // its final place when it first renders (flow `fitView` moves it ~20 ms later; measured: (305,85) -> (645,202)), so the
  // pointer is re-aimed at the card's current centre on every poll until the card really is under it.
  const centre = async (): Promise<{ x: number; y: number }> => {
    const box = (await card.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  await expect
    .poll(async () => {
      const { x, y } = await centre();
      await page.mouse.move(x, y);
      return card.evaluate((e) => e.matches(':hover'));
    })
    .toBe(true);
  await setAttempt('ready');
  await expect(card).toHaveAttribute('data-state', 'ready');
  await expect(card.locator('video')).toHaveCount(0);

  // Moving within the card (no leave, no enter) now starts the preview after the hover delay.
  const now = await centre();
  await page.mouse.move(now.x + 4, now.y + 4);
  await expect(card.locator('video')).toHaveCount(1, { timeout: 5_000 });
});
