// Live-app behavior specs: launch the built Electron app (`KINE_TEST_MODE=1 pnpm build` first), like e2e/canvas.spec.ts.
// These ignore the fixture server's baseURL; they drive the real renderer over the real engine.
import fs from 'node:fs';
import path from 'node:path';
import { expect } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from '../../e2e/helpers/kine-page';

export interface LiveApp {
  app: ElectronApplication;
  page: Page;
  dataDir: string;
  close(): Promise<void>;
}

export async function launchApp(): Promise<LiveApp> {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  const dataDir = fs.mkdtempSync(path.join(base, 'behavior-'));
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  const app = await electron.launch({ args: ['out/main/index.js'], env: { ...env, KINE_USER_DATA: dataDir } });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);
  return {
    app,
    page,
    dataDir,
    async close() {
      await app.close().catch(() => undefined);
      fs.rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

/** Posts a command or query through `window.kine` and resolves with its result envelope. */
export async function call(page: Page, kind: 'command' | 'query', type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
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

/** Creates and opens a project, then shows it (the store drives navigation in test builds). Returns its id. */
export async function openNewProject(page: Page, name: string): Promise<string> {
  const created = await call(page, 'command', 'project.create', { name });
  expect(created.ok).toBe(true);
  const projectId = (created.data as { id: string }).id;
  expect((await call(page, 'command', 'project.open', { id: projectId })).ok).toBe(true);
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, projectId);
  return projectId;
}

/** The computed colour a token resolves to, through a probe element. */
export const tokenColor = (page: Page, token: string): Promise<string> =>
  page.evaluate((t) => {
    const probe = document.createElement('span');
    probe.style.color = `var(${t})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, token);

/** The React Flow viewport zoom, read from the `.react-flow__viewport` transform. */
export const viewportZoom = (page: Page): Promise<number> =>
  page.locator('.react-flow__viewport').evaluate((el) => {
    const m = /scale\(([\d.e-]+)\)/.exec((el as HTMLElement).style.transform);
    return m ? Number(m[1]) : NaN;
  });

/** A new project with its Script node and one Sheet node (the Script -> Sheet edge). Returns both node ids. */
export async function scriptAndSheet(page: Page): Promise<{ script: string; sheet: string }> {
  // The sheet node body is behind the unfinished-UI flag; without it the node has no size, so no edge can attach.
  expect((await call(page, 'command', 'settings.update', { patch: { 'dev.flags': { characters: true } } })).ok).toBe(true);
  const projectId = await openNewProject(page, 'Edge Film');
  const made = await call(page, 'command', 'subject.create', { kind: 'prop', name: 'Paper crane' }, `project:${projectId}`);
  expect(made.ok).toBe(true);
  await expect(page.locator('.react-flow__node[data-id]')).toHaveCount(2);
  const snap = await call(page, 'query', 'project.snapshot', {}, `project:${projectId}`);
  const nodes = (snap.data as { nodes: { id: string; type: string }[] }).nodes;
  return { script: nodes.find((n) => n.type === 'script')!.id, sheet: nodes.find((n) => n.type === 'sheet')!.id };
}
