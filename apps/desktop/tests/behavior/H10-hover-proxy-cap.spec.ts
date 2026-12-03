import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from '../../e2e/helpers/kine-page';

// H10: hovering a ready video card plays a muted proxy, with a cap on simultaneous players; leaving stops it.
// Live shot cards (k-vcard) on the scene canvas. Launches the BUILT app with KINE_TEST_MODE=1 (`__kineStore`) and the fake
// `claude` for scene extraction; the ready takes are written to the store the way event patches land.
const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const SCRIPT = 'INT. READING ROOM - MORNING\nEsme and Bex find a paper crane on the table.\n';

let app: ElectronApplication;
let page: Page;
let dataDir: string;

async function call(type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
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

test.beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-h10-'));
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...env, KINE_USER_DATA: dataDir } });
  page = await app.firstWindow();
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
});

test.afterEach(async () => {
  await app.close().catch(() => undefined);
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('H10 hovering five ready cards plays at most four muted proxies; leaving stops them', async () => {
  test.setTimeout(90_000);
  expect((await call('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  const created = await call('project.create', { name: 'Hover Film', root: path.join(dataDir, 'projects') });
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
  const row = page.getByTestId('scene-row').first();
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole('button', { name: 'Generate videos' }).click();
  await expect(page.getByTestId('shots-node')).toHaveCount(1);
  const sceneId = await page.evaluate(() => {
    type Store = { getState(): { entities: Record<string, Record<string, unknown>> } };
    const nodes = (window as unknown as { __kineStore: Store }).__kineStore.getState().entities['nodes'] ?? {};
    return (Object.values(nodes).find((n) => (n as { type?: string }).type === 'shots') as { ref_id: string }).ref_id;
  });

  // Five ready cards in the scene's Shots node (W22), written the way event patches land.
  await page.evaluate((scene) => {
    type Store = { setState(f: (s: { entities: Record<string, Record<string, unknown>> }) => unknown): void };
    const store = (window as unknown as { __kineStore: Store }).__kineStore;
    const add: Record<string, Record<string, unknown>> = { shots: {}, cards: {}, takes: {}, attempts: {} };
    for (let i = 0; i < 5; i++) {
      add['shots']![`h-s${i}`] = { id: `h-s${i}`, scene_id: scene, order_key: `z${i}`, folder_name: `SH0${i + 1}`, prompt_override: 'p', duration_sec: 4 };
      add['cards']![`h-c${i}`] = { id: `h-c${i}`, node_id: `h-n${i}`, kind: 'shot_video', shot_id: `h-s${i}`, current_take_id: `h-t${i}`, selected_take_id: null, take_count: 1 };
      add['takes']![`h-t${i}`] = { id: `h-t${i}`, card_id: `h-c${i}`, status: 'ready', output_asset_id: `h-a${i}` };
      add['attempts']![`h-at${i}`] = { id: `h-at${i}`, take_id: `h-t${i}`, number: 1, state: 'ready' };
    }
    store.setState((s) => {
      const entities = { ...s.entities };
      for (const [k, rows] of Object.entries(add)) entities[k] = { ...entities[k], ...rows };
      return { entities };
    });
  }, sceneId);

  const card = (i: number) => page.locator(`.k-vcard[data-card-id="h-c${i}"]`);
  await expect(card(4)).toHaveAttribute('data-state', 'ready');
  await page.mouse.move(1, 1);
  await expect(page.locator('video')).toHaveCount(0);
  for (let i = 0; i < 4; i++) {
    await card(i).dispatchEvent('mouseover');
    await expect(card(i).locator('video')).toHaveCount(1);
  }
  await card(4).dispatchEvent('mouseover');
  await expect(card(4).locator('video')).toHaveCount(1);
  await expect(card(0).locator('video')).toHaveCount(0); // the least recently hovered lost its player
  await expect(page.locator('video')).toHaveCount(4);
  for (let i = 1; i < 5; i++) {
    const v = card(i).locator('video');
    expect(await v.evaluate((el: HTMLVideoElement) => el.muted)).toBe(true);
    expect(await v.getAttribute('src')).toMatch(/\?v=proxy$/);
  }
  for (let i = 0; i < 5; i++) await card(i).dispatchEvent('mouseout');
  await expect(page.locator('video')).toHaveCount(0);
});
