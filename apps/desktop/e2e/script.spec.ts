import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

function env(dataDir: string): Record<string, string> {
  const e = { ...process.env } as Record<string, string>;
  delete e['ELECTRON_RENDERER_URL'];
  return { ...e, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath', KINE_FAKE_CLAUDE_SCENARIO: 'ok' };
}

/** Posts a command or query through `window.kine` and resolves with its result envelope. */
async function call(page: Page, kind: 'command' | 'query', type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, kind, type, payload, stream }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 8000);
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

interface SnapshotNode {
  id: string;
  type: string;
  state: string;
  approval: string;
}
const nodesOf = async (page: Page, projectId: string): Promise<SnapshotNode[]> => {
  const r = await call(page, 'query', 'project.snapshot', {}, `project:${projectId}`);
  expect(r.ok).toBe(true);
  return (r.data as { nodes: SnapshotNode[] }).nodes;
};

let app: ElectronApplication | undefined;
let dataDir: string;

async function launch(): Promise<Page> {
  app = await electron.launch({ args: ['out/main/index.js'], env: env(dataDir) });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // Wait for the app snapshot so its screen choice cannot override ours afterwards.
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
  return page;
}

async function showProject(page: Page, projectId: string): Promise<void> {
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, projectId);
}

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'script-'));
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const SHOT = (name: string): string => path.resolve('test-results/ui', name);

test('paste -> inline edit (new version) -> Approve locks the script and creates the scenes node', async () => {
  const page = await launch();
  const created = await call(page, 'command', 'project.create', { name: 'Script Film' });
  const projectId = (created.data as { id: string }).id;
  expect((await call(page, 'command', 'project.open', { id: projectId })).ok).toBe(true);
  // Approve starts scene extraction (1.22): run it against the fake claude `ok` scenario.
  expect((await call(page, 'command', 'llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  await showProject(page, projectId);
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });

  const node = page.getByTestId('script-node');
  await expect(node).toBeVisible();
  await expect(node.getByRole('button', { name: 'Approve' })).toHaveCount(0); // empty "Paste" state
  await page.screenshot({ path: SHOT('script-empty.png') });

  await node.getByLabel('Paste script').fill('INT. KITCHEN - DAY\nA cat watches the rain.');
  await node.getByRole('button', { name: 'Save script' }).click();
  await expect(page.getByTestId('script-preview')).toContainText('A cat watches the rain.');
  await page.screenshot({ path: SHOT('script-pasted.png') });
  expect(fs.readFileSync(path.join(dataDir, 'projects', fs.readdirSync(path.join(dataDir, 'projects'))[0]!, 'script', 'v001.md'), 'utf8')).toContain('A cat watches the rain.');

  await node.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = node.getByLabel('Edit script');
  await expect(editor).toHaveValue(/A cat watches the rain/);
  await editor.fill('INT. KITCHEN - DAY\nA cat watches the snow.');
  await node.getByRole('button', { name: 'Save as new version' }).click();
  await expect(page.getByTestId('script-preview')).toContainText('the snow');
  const versions = await call(page, 'query', 'script.versions', {}, `project:${projectId}`);
  expect((versions.data as { version: number; source: string }[]).map((x) => [x.version, x.source])).toEqual([[1, 'pasted'], [2, 'edited']]);

  // Picker: an older version's text is fetched on selection (Q-1-102).
  await node.getByRole('button', { name: 'v1', exact: true }).click();
  await expect(page.getByTestId('script-preview')).toContainText('the rain');
  await node.getByRole('button', { name: 'v2', exact: true }).click();
  await expect(page.getByTestId('script-preview')).toContainText('the snow');

  await node.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByTestId('script-lock')).toBeVisible();
  await expect(node.getByLabel('Edit script')).toHaveCount(0);
  await expect(node.getByRole('button', { name: 'Approve' })).toHaveCount(0);
  await expect(node.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  await expect(page.locator('.react-flow__node[data-id]')).toHaveCount(2);
  await page.screenshot({ path: SHOT('script-locked.png') });

  const nodes = await nodesOf(page, projectId);
  expect(nodes.find((n) => n.type === 'script')).toMatchObject({ approval: 'locked' });
  const scenes = nodes.find((n) => n.type === 'scenes')!;
  expect(scenes.approval).toBe('none');
  // Created node-first (`preparing`), then extraction runs and the node settles `ready` (1.22, Q-1-115).
  expect(['preparing', 'working', 'ready']).toContain(scenes.state);
  await expect
    .poll(async () => (await nodesOf(page, projectId)).find((n) => n.type === 'scenes')?.state, { timeout: 20000 })
    .toBe('ready');

  const rejected = await call(page, 'command', 'script.paste', { text: 'late change' }, `project:${projectId}`);
  expect(rejected.ok).toBe(false);
  expect((rejected as { error: { code: string } }).error.code).toBe('locked');
});
