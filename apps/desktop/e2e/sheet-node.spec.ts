import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

const SHOT = (name: string): string => path.resolve('test-results/ui', name);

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
  nodes: { id: string; type: string; canvas: string; state: string }[];
  subjects: { id: string; name: string; kind: string; node_id: string; fields: Record<string, { value: string | null; source: string; missing: boolean }> }[];
  looks: { id: string; subject_id: string; name: string }[];
  cards: { id: string; kind: string; look_id: string | null }[];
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
  dataDir = fs.mkdtempSync(path.join(base, 'sheet-'));
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('sheet node: hidden while the flag is off; one node per subject, fields and looks persist across relaunch', async () => {
  let page = await launch();
  const created = await call(page, 'project.create', { name: 'Sheet Film' });
  const projectId = (created.data as { id: string }).id;
  const stream = `project:${projectId}`;
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);

  // Two subjects, one with a field the script gave (subject.create stands in for 2.01's extraction).
  const esme = await call(page, 'subject.create', { kind: 'character', name: 'Esme', fields: { role: 'lead' } }, stream);
  expect(esme.ok).toBe(true);
  expect((await call(page, 'subject.create', { kind: 'prop', name: 'Paper crane' }, stream)).ok).toBe(true);
  const snap = await snapshot(page, projectId);
  expect(snap.nodes.filter((n) => n.type === 'sheet')).toHaveLength(2);
  const esmeId = (esme.data as { subjectId: string }).subjectId;

  // Flag off: the nodes exist on the canvas but their bodies are empty.
  await showProject(page, projectId);
  await expect(page.locator('.react-flow__node-sheet')).toHaveCount(2);
  await expect(page.getByTestId('sheet-node')).toHaveCount(0);

  // Flag on: one node per subject, with its default look and sheet card.
  expect((await call(page, 'settings.update', { patch: { 'dev.flags': { characters: true } } })).ok).toBe(true);
  // Re-mount the canvas so its initial fit-to-view sees the full-size node bodies (the fit runs once, on init).
  await page.evaluate(() => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'home' } }));
  });
  await showProject(page, projectId);
  const node = page.getByTestId('sheet-node').filter({ hasText: 'Esme' });
  await expect(page.getByTestId('sheet-node')).toHaveCount(2);
  await expect(node).toBeVisible();
  await expect(node.getByTestId('look-row')).toHaveCount(1);
  await expect(node.getByTestId('generation-card')).toHaveCount(1);
  await expect(node.getByLabel('Role')).toHaveValue('lead');
  // Missing fields are marked: Role is present, the other four are not.
  await expect(node.locator('[data-missing="true"]')).toHaveCount(4);
  await expect(node.locator('[data-missing="false"]')).toHaveCount(1);

  // W8 (S2-T03) stacks Sheet i at y = 150 + i * (SHEET_NODE_H + 24), SHEET_NODE_H being the approved node's height.
  // Until S2-T17 replaces this body (fields form, look rows), the node is taller than that, so the next sheet covers
  // Esme's lower half. Select Esme first, as a user would: React Flow raises the selected node above the others.
  await node.getByText('Esme', { exact: true }).click();
  await expect(page.locator('.react-flow__node-sheet.selected')).toHaveCount(1);
  await expect(page.locator('.react-flow__node-sheet.selected').getByTestId('sheet-node')).toContainText('Esme');

  // Edit a field: the command round-trips and the mark goes away.
  await node.getByLabel('Age range').fill('late 20s');
  await node.getByRole('button', { name: 'Save fields' }).click();
  await expect.poll(async () => (await snapshot(page, projectId)).subjects.find((s) => s.id === esmeId)?.fields['ageRange']).toMatchObject({ value: 'late 20s', source: 'user', missing: false });
  await expect(node.locator('[data-missing="true"]')).toHaveCount(3);

  // Add a look: a second row with its own card.
  await node.getByLabel('New look name').fill('jacket');
  await node.getByRole('button', { name: 'Add look' }).click();
  await expect(node.getByTestId('look-row')).toHaveCount(2);
  await expect(node.getByTestId('generation-card')).toHaveCount(2);

  // Actions are present; a handler that lands in a later wave answers with an error, shown on the row.
  const row = node.getByTestId('look-row').first();
  for (const name of ['Upload', 'Generate', 'Lock']) await expect(row.getByRole('button', { name })).toBeVisible();
  await row.getByRole('button', { name: 'Lock' }).click();
  const dialog = page.getByRole('dialog', { name: 'Lock look' });
  await expect(dialog.getByText('No ready sheet to lock yet')).toBeVisible();
  await expect(dialog.getByText('Register for Seedance')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);

  // Zoom the canvas out (wheel) and pan the sheet nodes into view for the screenshot.
  const vp = page.viewportSize() ?? { width: 1280, height: 800 };
  const empty = { x: vp.width * 0.3, y: vp.height * 0.2 }; // bare pane: a node body would swallow the wheel
  await page.mouse.move(empty.x, empty.y);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 300);
  await expect
    .poll(async () => {
      const b = await node.boundingBox();
      return b !== null && b.height < vp.height;
    })
    .toBe(true);
  const box = (await node.boundingBox())!;
  if (box.x + box.width > vp.width || box.y < 0) {
    const from = empty;
    // C4: a plain drag on the empty canvas draws the marquee; Space held pans (C2).
    await page.mouse.move(from.x, from.y);
    await page.keyboard.down('Space');
    await page.mouse.down();
    await page.mouse.move(from.x - Math.max(0, box.x + box.width - vp.width + 40), from.y - Math.min(0, box.y), { steps: 5 });
    await page.mouse.up();
    await page.keyboard.up('Space');
  }
  await page.mouse.move(0, 0);
  await page.screenshot({ path: SHOT('sheet-node.png') });

  // Relaunch: fields and looks persisted; the flag too.
  await app!.close();
  page = await launch();
  await openProject(page, projectId);
  const again = page.getByTestId('sheet-node').filter({ hasText: 'Esme' });
  await expect(again.getByLabel('Age range')).toHaveValue('late 20s', { timeout: 15_000 });
  await expect(again.getByTestId('look-row')).toHaveCount(2);
  await expect(page.getByTestId('sheet-node')).toHaveCount(2);

  // Unknown subject -> invalid_request, with a message the UI can show.
  const bad = await call(page, 'subject.update', { subjectId: testUlid(), name: 'x' }, stream);
  expect(bad.ok).toBe(false);
});
