import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

function env(dataDir: string): Record<string, string> {
  const e = { ...process.env } as Record<string, string>;
  delete e['ELECTRON_RENDERER_URL'];
  return { ...e, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath' };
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
  x: number;
  y: number;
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
  dataDir = fs.mkdtempSync(path.join(base, 'canvas-'));
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('project opens on the root canvas with the Script node; a drag persists across relaunch', async () => {
  let page = await launch();
  const created = await call(page, 'command', 'project.create', { name: 'Canvas Film' });
  expect(created.ok).toBe(true);
  const projectId = (created.data as { id: string }).id;
  expect((await call(page, 'command', 'project.open', { id: projectId })).ok).toBe(true);
  await showProject(page, projectId);

  const node = page.locator('.react-flow__node[data-id]');
  await expect(node).toHaveCount(1);
  await expect(node.first()).toBeVisible();
  const before = (await nodesOf(page, projectId))[0]!;
  expect(before.type).toBe('script');

  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
  await page.screenshot({ path: path.resolve('test-results/ui/root-canvas.png') });

  const box = (await node.first().boundingBox())!;
  const cx = box.x + box.width / 2;
  // Grab the node's top padding: its paste field in the middle is `nodrag` (1.20).
  const cy = box.y + 6;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 60, { steps: 8 });
  await page.mouse.up();

  await expect.poll(async () => (await nodesOf(page, projectId))[0]!.x, { timeout: 5000 }).not.toBe(before.x);
  const moved = (await nodesOf(page, projectId))[0]!;
  expect(moved.y).not.toBe(before.y);

  await app!.close();
  page = await launch();
  expect((await call(page, 'command', 'project.open', { id: projectId })).ok).toBe(true);
  const after = await nodesOf(page, projectId);
  expect(after).toHaveLength(1);
  expect(after[0]).toMatchObject({ id: before.id, x: moved.x, y: moved.y });

  await showProject(page, projectId);
  await expect(page.locator('.react-flow__node[data-id]')).toHaveCount(1);
  const transform = await page.locator('.react-flow__node[data-id]').first().evaluate((el) => (el as HTMLElement).style.transform);
  expect(transform).toContain('translate(');
});
