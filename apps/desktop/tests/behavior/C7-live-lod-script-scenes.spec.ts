import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from '../../e2e/helpers/kine-page';

// C7 on the live canvas (Electron, the built app in out/): below 40% zoom the Script and Scenes nodes render their
// header only (icon, title, badge); at 100% they render their body. Needs `KINE_TEST_MODE=1 pnpm build` first.

const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const SCRIPT = 'INT. READING ROOM - MORNING\nEsme and Bex find a paper crane on the table.\n';

let app: ElectronApplication | undefined;
let dataDir: string;

function env(): Record<string, string> {
  const e = { ...process.env } as Record<string, string>;
  delete e['ELECTRON_RENDERER_URL'];
  return { ...e, KINE_USER_DATA: dataDir, KINE_FAKE_CLAUDE_SCENARIO: 'ok' };
}

async function call(page: Page, type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload, stream }) =>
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
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream, type, payload, sentAt: Date.now() });
      }),
    { id, type, payload, stream },
  );
}

/** Children of each node frame inside the test id, other than its handles and header. */
const census = (page: Page, testId: string) =>
  page.getByTestId(testId).evaluate((root) => {
    const node = root.querySelector<HTMLElement>('[data-kind]')!;
    return {
      lod: node.hasAttribute('data-lod'),
      extra: Array.from(node.children)
        .filter((c) => !c.matches('[data-handle], [data-part="head"]'))
        .map((c) => c.className),
      title: node.querySelector('[data-part="head"] [data-part="title"]')?.textContent ?? null,
      badge: node.querySelector('[data-part="head"] [data-part="badge"]') !== null,
      icon: node.querySelector('[data-part="head"] svg') !== null,
    };
  });

const zoom = (page: Page): Promise<number> =>
  page.locator('.react-flow__viewport').evaluate((el) => Number(/scale\(([\d.]+)\)/.exec((el as HTMLElement).style.transform)?.[1] ?? 'NaN'));

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'c7-live-'));
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('C7 live: below 40% zoom the Script and Scenes nodes render their header only', async () => {
  app = await electron.launch({ args: ['out/main/index.js'], env: env() });
  const page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: { getState(): { app: { loaded: boolean } } } }).__kineStore?.getState().app.loaded === true);

  expect((await call(page, 'llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  const created = await call(page, 'project.create', { name: 'C7 Film' });
  const projectId = (created.data as { id: string }).id;
  expect((await call(page, 'project.open', { id: projectId })).ok).toBe(true);
  const stream = `project:${projectId}`;
  const pasted = await call(page, 'script.paste', { text: SCRIPT }, stream);
  expect((await call(page, 'script.approve', { versionId: (pasted.data as { versionId: string }).versionId }, stream)).ok).toBe(true);
  await page.evaluate((id) => {
    const store = (window as unknown as { __kineStore: { setState(f: (s: { ui: object }) => unknown): void } }).__kineStore;
    store.setState((s) => ({ ui: { ...s.ui, screen: 'project', projectId: id } }));
  }, projectId);

  await expect(page.getByTestId('scenes-node').getByTestId('scene-row').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('script-preview')).toBeVisible();
  for (const id of ['script-node', 'scenes-node']) {
    const full = await census(page, id);
    expect(full.lod).toBe(false);
    expect(full.extra.length).toBeGreaterThan(0);
  }

  // Zoom out with the wheel over an empty part of the canvas until the viewport is below 40%.
  const pane = page.getByTestId('root-canvas');
  const box = (await pane.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  for (let i = 0; i < 20 && (await zoom(page)) >= 0.4; i++) await page.mouse.wheel(0, 400);
  expect(await zoom(page)).toBeLessThan(0.4);

  await expect(page.getByTestId('script-preview')).toHaveCount(0);
  await expect(page.getByTestId('scene-row')).toHaveCount(0);
  expect(await census(page, 'script-node')).toEqual({ lod: true, extra: [], title: 'Script', badge: true, icon: true });
  expect(await census(page, 'scenes-node')).toEqual({ lod: true, extra: [], title: 'Scenes', badge: true, icon: true });
});
