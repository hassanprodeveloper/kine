import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

// A `.mjs` path: test builds run it through node on every platform (Q-1-113).
const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const SHOT = (name: string): string => path.resolve('test-results/ui', name);
const SCRIPT = 'INT. READING ROOM - MORNING\nEsme and Bex find a paper crane on the table.\n\nINT. ARCHIVE ROOM - DUSK\nMina finds an empty drawer.\n';

let app: ElectronApplication | undefined;
let dataDir: string;

function env(extra: Record<string, string>): Record<string, string> {
  const e = { ...process.env } as Record<string, string>;
  delete e['ELECTRON_RENDERER_URL'];
  return { ...e, KINE_USER_DATA: dataDir, ...extra };
}

async function launch(extra: Record<string, string> = {}): Promise<Page> {
  app = await electron.launch({ args: ['out/main/index.js'], env: env(extra) });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
  return page;
}

async function call(page: Page, type: string, payload: unknown, stream = 'app', kind: 'command' | 'query' = 'command'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, kind, type, payload, stream }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 15000);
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

async function showProject(page: Page, projectId: string): Promise<void> {
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, projectId);
}

/** Project with an approved script whose extraction the fake `claude` answers. */
async function approvedProject(page: Page): Promise<string> {
  expect((await call(page, 'llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  const created = await call(page, 'project.create', { name: 'Shots Film' });
  const projectId = (created.data as { id: string }).id;
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  const stream = `project:${projectId}`;
  const pasted = await call(page, 'script.paste', { text: SCRIPT }, stream);
  expect(pasted.ok).toBe(true);
  expect((await call(page, 'script.approve', { versionId: (pasted.data as { versionId: string }).versionId }, stream)).ok).toBe(true);
  await showProject(page, projectId);
  return projectId;
}

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'shots-'));
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** The first scene row's id: the project snapshot lists scenes in `order_key` order, as the Scenes node does. */
async function firstSceneId(page: Page, projectId: string): Promise<string> {
  const snap = await call(page, 'project.snapshot', {}, `project:${projectId}`, 'query');
  return (snap.data as { scenes: { id: string }[] }).scenes[0]!.id;
}

// W22 (S2-T04b): the Shots node stands on the root canvas and holds the scene's video cards. Shots are made with the
// `shot.create` command: the old manual "Add shot" form on the scene canvas has no design (U24).
test('Create videos puts the Shots node on the root canvas; a shot (prompt, duration) shows as its card and persists across relaunch', async () => {
  let page = await launch();
  const projectId = await approvedProject(page);
  const stream = `project:${projectId}`;
  const row = page.getByTestId('scene-row').first();
  await expect(row).toBeVisible({ timeout: 30_000 });

  await row.getByRole('button', { name: 'Create videos' }).click();
  const shots = page.getByTestId('shots-node');
  await expect(shots).toHaveCount(1);
  await expect(page.getByTestId('root-canvas')).toBeVisible();
  await expect(page.getByTestId('scene-canvas')).toHaveCount(0);
  await expect(shots.getByTestId('generation-card')).toHaveCount(0);
  await page.screenshot({ path: SHOT('shots-empty.png') });

  // A duration outside the model's range is refused with a readable error and adds nothing.
  const sceneId = await firstSceneId(page, projectId);
  const refused = await call(page, 'shot.create', { sceneId, prompt: 'A paper crane lands on the table.', durationSec: 3 }, stream);
  expect(refused.ok).toBe(false);
  expect(JSON.stringify(refused.error)).toContain('4 to 30');
  await expect(shots.getByTestId('generation-card')).toHaveCount(0);

  expect((await call(page, 'shot.create', { sceneId, prompt: 'A paper crane lands on the table.', durationSec: 4 }, stream)).ok).toBe(true);
  const card = shots.getByTestId('generation-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('SH01');
  await expect(card).toContainText('A paper crane lands on the table.');
  await expect(card.getByTestId('card-badge')).toHaveText('Not generated');
  await page.screenshot({ path: SHOT('shots-one-shot.png') });

  // A second Create videos on the same scene reuses its node.
  await page.getByTestId('scene-row').first().getByRole('button', { name: 'Create videos' }).click();
  await expect(page.getByTestId('shots-node')).toHaveCount(1);
  await expect(page.getByTestId('generation-card')).toHaveCount(1);
  const snap = await call(page, 'project.snapshot', {}, stream, 'query');
  expect((snap.data as { nodes: { type: string }[] }).nodes.filter((n) => n.type === 'shots')).toHaveLength(1);

  // Relaunch keeps the shot: its card is back in the Shots node, with the stored prompt.
  await app!.close();
  page = await launch();
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  await showProject(page, projectId);
  const again = page.getByTestId('shots-node').getByTestId('generation-card');
  await expect(again).toHaveCount(1, { timeout: 15_000 });
  await expect(again).toContainText('SH01');
  await expect(again).toContainText('A paper crane lands on the table.');
  // The stored duration came back with the shot row the card reads.
  const stored = () =>
    page.evaluate((scene) => {
      const store = (window as unknown as { __kineStore: { getState(): { entities: Record<string, Record<string, unknown>> } } }).__kineStore;
      return Object.values(store.getState().entities['shots'] ?? {})
        .map((h) => h as { scene_id?: string; duration_sec?: number; prompt_override?: string })
        .filter((h) => h.scene_id === scene)
        .map((h) => ({ duration_sec: h.duration_sec, prompt_override: h.prompt_override }));
    }, sceneId);
  await expect.poll(stored).toEqual([{ duration_sec: 4, prompt_override: 'A paper crane lands on the table.' }]);
});
