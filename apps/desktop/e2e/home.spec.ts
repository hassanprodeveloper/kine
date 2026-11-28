import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { testUlid, type ResultEnvelope } from './helpers/kine-page';

const SHOTS = path.resolve('test-results/ui');

function env(dataDir: string): Record<string, string> {
  const e = { ...process.env } as Record<string, string>;
  delete e['ELECTRON_RENDERER_URL'];
  return { ...e, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath' };
}

async function send(page: Page, type: string, payload: unknown): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload }) =>
      new Promise<ResultEnvelope>((resolve, reject) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const timer = setTimeout(() => reject(new Error(`no result for ${type}`)), 15_000);
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            clearTimeout(timer);
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream: 'app', type, payload, sentAt: Date.now() });
      }),
    { id, type, payload },
  );
}

type TestStore = { getState(): { app: { loaded: boolean }; ui: { screen: string; projectId: string | null } }; setState(s: unknown): void };
const store = <T,>(page: Page, fn: (s: TestStore) => T): Promise<T> =>
  page.evaluate((src) => new Function('s', `return (${src})(s)`)((window as unknown as { __kineStore: TestStore }).__kineStore) as T, fn.toString());

let app: ElectronApplication;
let page: Page;
let dataDir: string;

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'home-'));
  fs.mkdirSync(SHOTS, { recursive: true });
  app = await electron.launch({ args: ['out/main/index.js'], env: env(dataDir) });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: TestStore }).__kineStore?.getState().app.loaded === true);
  // First run would route to onboarding (1.13); this spec starts on Home.
  await page.evaluate(() => {
    const s = (window as unknown as { __kineStore: TestStore }).__kineStore;
    s.setState({ ui: { ...(s.getState().ui), screen: 'home' } });
  });
});

test.afterEach(async () => {
  await app.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function createProject(name: string): Promise<void> {
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill(name);
  await page.getByRole('button', { name: 'Create' }).click();
  await expect(page.getByRole('button', { name: `Open ${name}`, exact: true })).toBeVisible();
}

test('home: empty, create, rename, open, trash', async () => {
  const projectsRoot = path.join(dataDir, 'projects');

  await expect(page.getByText('No projects yet')).toBeVisible();
  await page.screenshot({ path: path.join(SHOTS, 'home-empty.png') });

  // create -> appears (and stays closed: still on Home)
  await createProject('Night Train');
  await createProject('Harbor Lights');
  expect(fs.existsSync(path.join(projectsRoot, 'night-train', 'project.db'))).toBe(true);
  expect(await store(page, (s) => s.getState().ui.screen)).toBe('home');
  await page.screenshot({ path: path.join(SHOTS, 'home-list.png') });

  // rename -> name changes, folder does not
  await page.getByRole('button', { name: 'Rename Night Train' }).click();
  await page.screenshot({ path: path.join(SHOTS, 'home-rename.png') });
  await page.getByLabel('Project name').fill('Night Train Cut');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Open Night Train Cut', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open Night Train', exact: true })).toHaveCount(0);
  expect(fs.readdirSync(projectsRoot).sort()).toEqual(['harbor-lights', 'night-train']);

  // open -> project screen
  await page.getByRole('button', { name: 'Open Night Train Cut', exact: true }).click();
  await expect.poll(() => store(page, (s) => s.getState().ui.screen)).toBe('project');
  const openId = (await store(page, (s) => s.getState().ui.projectId))!;
  expect(openId).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);

  // back on Home, an open project cannot be trashed
  await page.evaluate(() => {
    const s = (window as unknown as { __kineStore: TestStore }).__kineStore;
    s.setState({ ui: { screen: 'home', projectId: null } });
  });
  await page.getByRole('button', { name: 'Move Night Train Cut to trash' }).click();
  await page.getByRole('button', { name: 'Move to trash', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Close the project');
  expect(fs.existsSync(path.join(projectsRoot, 'night-train'))).toBe(true);

  // closed -> trash -> gone from the list and out of the projects root
  expect((await send(page, 'project.close', { id: openId })).ok).toBe(true);
  await page.getByRole('button', { name: 'Move to trash', exact: true }).click();
  await page.screenshot({ path: path.join(SHOTS, 'home-trash.png') });
  await expect(page.getByRole('button', { name: 'Open Night Train Cut', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Open Harbor Lights', exact: true })).toBeVisible();
  expect(fs.readdirSync(projectsRoot)).toEqual(['harbor-lights']);
});
