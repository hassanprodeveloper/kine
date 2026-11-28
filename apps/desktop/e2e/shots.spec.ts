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

test('Create videos opens the shots canvas; a manual shot (prompt, duration) persists across relaunch; Back returns', async () => {
  let page = await launch();
  const projectId = await approvedProject(page);
  const row = page.getByTestId('scene-row').first();
  await expect(row).toBeVisible({ timeout: 30_000 });

  await row.getByRole('button', { name: 'Create videos' }).click();
  const canvas = page.getByTestId('scene-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas.getByText('No shots yet')).toBeVisible();
  await page.screenshot({ path: SHOT('shots-empty.png') });

  // A duration outside the model's range is refused with a readable error and adds nothing.
  await canvas.getByLabel('Prompt').fill('A paper crane lands on the table.');
  await canvas.getByLabel('Duration (seconds)').fill('3');
  await canvas.getByRole('button', { name: 'Add shot' }).click();
  await expect(canvas.getByRole('alert')).toContainText('4 to 30');
  await expect(page.getByTestId('shot-card')).toHaveCount(0);
  await page.screenshot({ path: SHOT('shots-duration-error.png') });

  await canvas.getByLabel('Duration (seconds)').fill('4');
  await canvas.getByRole('button', { name: 'Add shot' }).click();
  const card = page.getByTestId('shot-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('SH01');
  await expect(card.getByLabel('Prompt')).toHaveValue('A paper crane lands on the table.');
  await expect(card.getByLabel('Duration (seconds)')).toHaveValue('4');
  await page.screenshot({ path: SHOT('shots-one-shot.png') });

  // Back returns to the root canvas, where the scene's shots node now stands.
  await canvas.getByRole('button', { name: 'Back' }).click();
  await expect(page.getByTestId('scenes-node')).toBeVisible();
  await expect(page.getByTestId('shots-node')).toHaveCount(1);
  // A second Create videos on the same scene reuses its node.
  await page.getByTestId('scene-row').first().getByRole('button', { name: 'Create videos' }).click();
  await expect(page.getByTestId('shot-card')).toHaveCount(1);
  await page.getByTestId('scene-canvas').getByRole('button', { name: 'Back' }).click();
  const snap = await call(page, 'project.snapshot', {}, `project:${projectId}`, 'query');
  expect((snap.data as { nodes: { type: string }[] }).nodes.filter((n) => n.type === 'shots')).toHaveLength(1);

  // Relaunch keeps the shot.
  await app!.close();
  page = await launch();
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  await showProject(page, projectId);
  await page.getByTestId('shots-node').getByRole('button', { name: 'Open shots' }).click();
  await expect(page.getByTestId('shot-card')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId('shot-card').getByLabel('Prompt')).toHaveValue('A paper crane lands on the table.');
  await expect(page.getByTestId('shot-card').getByLabel('Duration (seconds)')).toHaveValue('4');
});
