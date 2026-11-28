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

interface SnapshotScene {
  id: string;
  slugline: string | null;
  style_override: Record<string, unknown> | null;
}
interface Snapshot {
  project: { style: Record<string, unknown> };
  nodes: { id: string; type: string; canvas: string; state: string; x: number; y: number }[];
  scenes: SnapshotScene[];
}
const snapshot = async (page: Page, projectId: string): Promise<Snapshot> => {
  const r = await call(page, 'project.snapshot', {}, `project:${projectId}`, 'query');
  expect(r.ok).toBe(true);
  return r.data as Snapshot;
};

async function openProject(page: Page, projectId: string): Promise<void> {
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  await showProject(page, projectId);
}

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'style-'));
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('style node: hidden while the flag is off; edit and scene override persist across relaunch', async () => {
  let page = await launch();
  expect((await call(page, 'llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  const created = await call(page, 'project.create', { name: 'Style Film' });
  const projectId = (created.data as { id: string }).id;
  const stream = `project:${projectId}`;
  await openProject(page, projectId);
  const pasted = await call(page, 'script.paste', { text: SCRIPT }, stream);
  expect(pasted.ok).toBe(true);
  expect((await call(page, 'script.approve', { versionId: (pasted.data as { versionId: string }).versionId }, stream)).ok).toBe(true);
  await expect(page.getByTestId('scenes-node').getByTestId('scene-row').first()).toBeVisible({ timeout: 30_000 });

  // style.update creates the root style node (ready) even with the flag off, but its body stays empty.
  const first = await call(page, 'style.update', { style: { lens: '35mm' } }, stream);
  expect(first.ok).toBe(true);
  const styleNodes = (await snapshot(page, projectId)).nodes.filter((n) => n.type === 'style');
  expect(styleNodes).toHaveLength(1);
  expect(styleNodes[0]).toMatchObject({ canvas: 'root', state: 'ready', x: 0, y: -560 });
  await expect(page.locator('.react-flow__node-style')).toHaveCount(1);
  await expect(page.getByTestId('style-node')).toHaveCount(0);
  await expect(page.getByTestId('scenes-node').getByRole('button', { name: 'Style override' })).toHaveCount(0);

  // Flag on: the body and the per-scene entry appear.
  expect((await call(page, 'settings.update', { patch: { 'dev.flags': { characters: true } } })).ok).toBe(true);
  const node = page.getByTestId('style-node');
  await expect(node).toBeVisible();
  await expect(node.getByLabel('Lens')).toHaveValue('35mm');

  await node.getByLabel('Lighting').fill('low sun');
  await node.getByLabel('Free text').fill('Quiet and cold');
  await node.getByRole('button', { name: 'Save style' }).click();
  await expect.poll(async () => (await snapshot(page, projectId)).project.style).toEqual({ lens: '35mm', lighting: 'low sun', freeText: 'Quiet and cold' });
  await expect(node.getByRole('button', { name: 'Save style' })).toBeDisabled();

  // Scene override from the scene row.
  const row = page.getByTestId('scene-row').first();
  await row.getByRole('button', { name: 'Style override' }).click();
  await row.getByLabel('Palette').fill('mono');
  await row.getByRole('button', { name: 'Save override' }).click();
  const sceneId = (await snapshot(page, projectId)).scenes[0]!.id;
  await expect.poll(async () => (await snapshot(page, projectId)).scenes.find((s) => s.id === sceneId)?.style_override).toEqual({ palette: 'mono' });
  await expect(row.getByText('Overrides project style')).toBeVisible();
  await page.mouse.move(0, 0);
  await page.screenshot({ path: SHOT('style-node.png') });

  // Relaunch: the block, the override and the flag persisted.
  await app!.close();
  page = await launch();
  await openProject(page, projectId);
  const again = page.getByTestId('style-node');
  await expect(again.getByLabel('Lighting')).toHaveValue('low sun', { timeout: 15_000 });
  await expect(again.getByLabel('Lens')).toHaveValue('35mm');
  await expect(page.getByTestId('scene-row').first().getByText('Overrides project style')).toBeVisible();

  // Clearing the override restores the project style.
  const row2 = page.getByTestId('scene-row').first();
  await row2.getByRole('button', { name: 'Style override' }).click();
  await row2.getByRole('button', { name: 'Clear override' }).click();
  await expect.poll(async () => (await snapshot(page, projectId)).scenes.find((s) => s.id === sceneId)?.style_override).toBeNull();
  await expect(row2.getByText('Overrides project style')).toHaveCount(0);
  expect((await snapshot(page, projectId)).nodes.filter((n) => n.type === 'style')).toHaveLength(1);

  // Unknown scene -> invalid_request.
  const bad = await call(page, 'scene.styleOverride', { sceneId: testUlid(), style: null }, stream);
  expect(bad.ok).toBe(false);
});
