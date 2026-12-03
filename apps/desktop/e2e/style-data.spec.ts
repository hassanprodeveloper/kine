// Style data without a Style node (S2-T02, W1; replaces style-node.spec.ts): `style.update` and
// `scene.styleOverride` keep their payloads, persist across relaunch, and never create or render a node.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

// A `.mjs` path: test builds run it through node on every platform (Q-1-113).
const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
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

interface Snapshot {
  project: { style: Record<string, unknown> };
  nodes: { id: string; type: string }[];
  scenes: { id: string; style_override: Record<string, unknown> | null }[];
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
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('style data: project style and scene override round-trip and persist with no Style node', async () => {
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

  // style.update saves the block and creates no node, in the data or on the canvas.
  const first = await call(page, 'style.update', { style: { lens: '35mm' } }, stream);
  expect(first.ok).toBe(true);
  const second = await call(page, 'style.update', { style: { lens: '35mm', lighting: 'low sun', freeText: 'Quiet and cold' } }, stream);
  expect(second.ok).toBe(true);
  await expect.poll(async () => (await snapshot(page, projectId)).project.style).toEqual({ lens: '35mm', lighting: 'low sun', freeText: 'Quiet and cold' });
  expect((await snapshot(page, projectId)).nodes.filter((n) => n.type === 'style')).toHaveLength(0);
  await expect(page.locator('.react-flow__node-style')).toHaveCount(0);
  await expect(page.getByTestId('style-node')).toHaveCount(0);

  // scene.styleOverride saves an override on one scene.
  const sceneId = (await snapshot(page, projectId)).scenes[0]!.id;
  expect((await call(page, 'scene.styleOverride', { sceneId, style: { palette: 'mono' } }, stream)).ok).toBe(true);
  await expect.poll(async () => (await snapshot(page, projectId)).scenes.find((s) => s.id === sceneId)?.style_override).toEqual({ palette: 'mono' });

  // Relaunch: the block and the override persisted; still no Style node.
  await app!.close();
  page = await launch();
  await openProject(page, projectId);
  const again = await snapshot(page, projectId);
  expect(again.project.style).toEqual({ lens: '35mm', lighting: 'low sun', freeText: 'Quiet and cold' });
  expect(again.scenes.find((s) => s.id === sceneId)?.style_override).toEqual({ palette: 'mono' });
  expect(again.nodes.filter((n) => n.type === 'style')).toHaveLength(0);
  await expect(page.getByTestId('scenes-node').getByTestId('scene-row').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.react-flow__node-style')).toHaveCount(0);

  // Clearing the override restores the project style.
  expect((await call(page, 'scene.styleOverride', { sceneId, style: null }, stream)).ok).toBe(true);
  await expect.poll(async () => (await snapshot(page, projectId)).scenes.find((s) => s.id === sceneId)?.style_override).toBeNull();
  expect((await snapshot(page, projectId)).nodes.filter((n) => n.type === 'style')).toHaveLength(0);

  // Unknown scene -> invalid_request.
  const bad = await call(page, 'scene.styleOverride', { sceneId: testUlid(), style: null }, stream);
  expect(bad.ok).toBe(false);
});
