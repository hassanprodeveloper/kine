import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Locator, type Page } from 'playwright';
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
  return { ...e, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath', ...extra };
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
  order_key: string;
  slugline: string | null;
  summary: string | null;
  est_duration_sec: number | null;
  folder_name: string;
}
const scenesOf = async (page: Page, projectId: string): Promise<SnapshotScene[]> => {
  const r = await call(page, 'project.snapshot', {}, `project:${projectId}`, 'query');
  expect(r.ok).toBe(true);
  return (r.data as { scenes: SnapshotScene[] }).scenes;
};

/** Project with an approved script whose extraction the fake `claude` answers (or fails, per scenario). */
async function approvedProject(page: Page): Promise<string> {
  expect((await call(page, 'llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  const created = await call(page, 'project.create', { name: 'Scenes Film' });
  const projectId = (created.data as { id: string }).id;
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  const stream = `project:${projectId}`;
  const pasted = await call(page, 'script.paste', { text: SCRIPT }, stream);
  expect(pasted.ok).toBe(true);
  expect((await call(page, 'script.approve', { versionId: (pasted.data as { versionId: string }).versionId }, stream)).ok).toBe(true);
  await showProject(page, projectId);
  return projectId;
}

const rowWith = (page: Page, text: string): Locator => page.getByTestId('scene-row').filter({ hasText: text });

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'scenes-'));
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('approve script -> scenes list; edit, add, delete, reorder persist across relaunch; Approve list', async () => {
  let page = await launch();
  const projectId = await approvedProject(page);
  const stream = `project:${projectId}`;

  const node = page.getByTestId('scenes-node');
  await expect(node.getByTestId('scene-row').first()).toBeVisible({ timeout: 30_000 });
  const extracted = await scenesOf(page, projectId);
  expect(extracted.length).toBe(5);
  await expect(node.getByText('Approve list')).toBeVisible();
  await page.screenshot({ path: SHOT('scenes-ready.png') });

  // Add: a new scene has every field empty and highlighted.
  await node.getByRole('button', { name: 'Add scene', exact: true }).click();
  const draftRow = page.getByTestId('scene-row').filter({ has: page.getByLabel('Slugline') });
  await expect(draftRow).toBeVisible();
  await page.screenshot({ path: SHOT('scenes-editing.png') });
  await draftRow.getByLabel('Slugline').fill('EXT. HARBOUR - NIGHT');
  await draftRow.getByLabel('Estimated duration (seconds)').fill('40');
  await draftRow.getByRole('button', { name: 'Save scene' }).click();
  await expect(rowWith(page, 'EXT. HARBOUR - NIGHT')).toContainText('Missing summary');
  await expect(rowWith(page, 'EXT. HARBOUR - NIGHT')).toContainText('1 missing');
  await page.screenshot({ path: SHOT('scenes-missing.png') });

  // Edit the first scene.
  await rowWith(page, 'INT. READING ROOM - MORNING').getByRole('button', { name: 'Edit scene' }).click();
  const form = page.getByTestId('scene-row').filter({ has: page.getByLabel('Slugline') });
  await form.getByLabel('Slugline').fill('INT. READING ROOM - EARLY MORNING');
  await form.getByRole('button', { name: 'Save scene' }).click();
  await expect(rowWith(page, 'EARLY MORNING')).toBeVisible();

  // Reorder: the first scene moves down one place (one row's key changes, 02 §1).
  const before = await scenesOf(page, projectId);
  await rowWith(page, 'EARLY MORNING').getByRole('button', { name: 'Move down' }).click();
  await expect.poll(async () => (await scenesOf(page, projectId))[1]?.slugline).toContain('EARLY MORNING');
  const after = await scenesOf(page, projectId);
  const changed = after.filter((s) => before.find((b) => b.id === s.id)?.order_key !== s.order_key);
  expect(changed.map((s) => s.slugline)).toEqual(['INT. READING ROOM - EARLY MORNING']);
  expect(after.map((s) => s.folder_name).sort()).toEqual(before.map((s) => s.folder_name).sort());

  // Delete the second extracted scene (INT. ARCHIVE ROOM - DUSK).
  await rowWith(page, 'INT. ARCHIVE ROOM - DUSK').getByRole('button', { name: 'Delete scene' }).click();
  await expect(rowWith(page, 'INT. ARCHIVE ROOM - DUSK')).toHaveCount(0);

  const expected = (await scenesOf(page, projectId)).map((s) => s.slugline);
  expect(expected).toHaveLength(5);

  // Approve the list.
  await node.getByRole('button', { name: 'Approve list' }).click();
  await expect(node.getByText('Approved', { exact: true })).toBeVisible();
  await expect(node.getByRole('button', { name: 'Approve list' })).toHaveCount(0);
  await page.screenshot({ path: SHOT('scenes-approved.png') });

  // Relaunch: everything persisted.
  await app!.close();
  page = await launch();
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  await showProject(page, projectId);
  await expect(page.getByTestId('scenes-node').getByTestId('scene-row').first()).toBeVisible({ timeout: 15_000 });
  expect((await scenesOf(page, projectId)).map((s) => s.slugline)).toEqual(expected);
  await expect(page.getByTestId('scenes-node').getByText('Approved', { exact: true })).toBeVisible();
  // Scenes stay editable after approval until their shots node exists (04 §7).
  expect((await call(page, 'scene.create', {}, stream)).ok).toBe(true);
});

test('a failed extraction shows the reason and Retry; Retry re-runs it', async () => {
  let page = await launch({ KINE_FAKE_CLAUDE_SCENARIO: 'crash' });
  const projectId = await approvedProject(page);
  const node = page.getByTestId('scenes-node');
  await expect(node.getByRole('button', { name: 'Retry' })).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: SHOT('scenes-failed.png') });

  await app!.close();
  page = await launch({ KINE_FAKE_CLAUDE_SCENARIO: 'ok' });
  expect((await call(page, 'llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  await showProject(page, projectId);
  await page.getByTestId('scenes-node').getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByTestId('scenes-node').getByTestId('scene-row').first()).toBeVisible({ timeout: 30_000 });
  expect((await scenesOf(page, projectId)).length).toBe(5);
});
