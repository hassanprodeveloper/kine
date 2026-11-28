// Task 1.32: the take detail overlay. One ready take is seeded straight into project.db (a failed attempt then a ready one, a job with
// its provider id, an original and a proxy asset backed by the committed 2 s fixture clip), so nothing here waits on a provider.
// Needs a KINE_TEST_MODE=1 build (`__kineStore`, Q-1-26). Reveal is checked against a stub of main's `shell.showItemInFolder`.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { revealed, stubReveal, testUlid, type ResultEnvelope } from './helpers/kine-page';

// No @types/better-sqlite3 in this package: a minimal local shape for the seed inserts.
interface SeedDb {
  pragma(s: string): unknown;
  prepare(sql: string): { run(...a: unknown[]): unknown };
  close(): void;
}
const Database = createRequire(import.meta.url)('better-sqlite3') as new (file: string) => SeedDb;

const CLIP = path.resolve('../../tooling/fake-provider/media/clip.mp4');
const SHOT = (name: string): string => path.resolve('test-results/ui', name);
const REL = 'scenes/S001_rooftop/SH01/takes/T01_std_720p_seedance-2-5.mp4';
const PROXY_REL = 'proxies/T01.proxy.mp4';
const PROMPT = 'A fox runs across a rooftop at dusk';
const JOB = 'cgt-e2e-overlay-0001';

let app: ElectronApplication | undefined;
let page: Page;
let dataDir: string;
let projectId = '';
let projectRoot = '';
const ids = { take: testUlid(), original: testUlid(), proxy: testUlid(), card: testUlid(), scene: testUlid(), shot: testUlid() };

async function command(type: string, payload: unknown, stream = 'app'): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload, stream }) =>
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
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream, type, payload, sentAt: Date.now() });
      }),
    { id, type, payload, stream },
  );
}

type Store = { getState(): { app: { loaded: boolean } }; setState(f: (s: { ui: object }) => unknown): void };
const setUi = (patch: Record<string, unknown>): Promise<void> =>
  page.evaluate((p) => {
    (window as unknown as { __kineStore: Store }).__kineStore.setState((s) => ({ ui: { ...s.ui, ...p } }));
  }, patch);

async function launch(): Promise<void> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({ args: ['out/main/index.js'], env: { ...env, KINE_USER_DATA: dataDir } });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => (window as unknown as { __kineStore?: Store }).__kineStore?.getState().app.loaded === true);
}

test.beforeEach(async () => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'overlay-'));
  fs.mkdirSync(path.resolve('test-results/ui'), { recursive: true });
  await launch();
  await stubReveal(app!);
  const created = await command('project.create', { name: 'Overlay Film', root: path.join(dataDir, 'projects') });
  expect(created.ok, JSON.stringify(created.error)).toBe(true);
  const data = created.data as { id: string; absPath: string };
  projectId = data.id;
  projectRoot = data.absPath;
  expect((await command('project.open', { id: projectId })).ok).toBe(true);

  for (const rel of [REL, PROXY_REL]) {
    fs.mkdirSync(path.dirname(path.join(projectRoot, rel)), { recursive: true });
    fs.copyFileSync(CLIP, path.join(projectRoot, rel));
  }
  // The engine holds the db: WAL + busy_timeout.
  const db = new Database(path.join(projectRoot, 'project.db'));
  db.pragma('busy_timeout = 5000');
  const request = { prompt: PROMPT, modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { resolution: '720p', duration: 5, draft: false, referencePath: `${projectRoot}/refs/x.png`, callback: 'https://hooks.example.com/x' }, relPath: REL };
  db.prepare("INSERT INTO node (id,type,canvas,ref_id,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shot',?,?,'shot:x','ready','none',1,1)").run(`scene:${ids.scene}`, ids.shot);
  // The scene's Shots node on the root canvas holds the card (W22); the card itself still sits on its legacy `shot` node.
  db.prepare("INSERT INTO node (id,type,canvas,ref_id,idem_key,state,approval,created_at,updated_at) VALUES ('ns','shots','root',?,?,'ready','none',1,1)").run(ids.scene, `shots:${ids.scene}`);
  db.prepare("INSERT INTO scene (id,order_key,folder_name,shots_node_id) VALUES (?,'a','S001_rooftop','ns')").run(ids.scene);
  db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,'a','SH01',5,'seedance-2.5','{}','{}',?)").run(ids.shot, ids.scene, PROMPT);
  db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES (?,'video','take',?,'ready','generated','video/mp4',1)").run(ids.original, REL);
  db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,mime,created_at) VALUES (?,'video','proxy',?,'ready','derived',?,'video/mp4',2)").run(ids.proxy, PROXY_REL, ids.original);
  db.prepare("INSERT INTO card (id,node_id,kind,shot_id,current_take_id,selected_take_id,take_count) VALUES (?,'n1','shot_video',?,?,?,1)").run(ids.card, ids.shot, ids.take, ids.take);
  db.prepare(
    "INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,output_asset_id,created_at,finished_at) VALUES (?,?,1,0,'standard','seedance-2.5','byteplus',?,'ready',?,1700000000000,1700000062000)",
  ).run(ids.take, ids.card, JSON.stringify(request), ids.original);
  const error = { code: 'provider_error', message: 'The provider could not render this prompt: https://api.example.com/v3/tasks/abc', retryable: true, at: 1700000009000 };
  db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,error_json,created_at,submitted_at,finished_at) VALUES (?,?,1,'user','failed',?,1700000000000,1700000002000,1700000009000)").run(testUlid(), ids.take, JSON.stringify(error));
  const ready = testUlid();
  db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at,submitted_at,finished_at) VALUES (?,?,2,'user','ready',1700000010000,1700000012000,1700000062000)").run(ready, ids.take);
  db.prepare("INSERT INTO job (id,attempt_id,provider,model_id,idem_key,provider_job_id,mode,submit_started_at,terminal) VALUES (?,?,'byteplus','seedance-2.5','idem-overlay',?,'async',1700000012000,1)").run(testUlid(), ready, JOB);
  db.close();
  await setUi({ screen: 'project', projectId });
});

test.afterEach(async () => {
  await app?.close().catch(() => undefined);
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** The ready card in the scene's Shots node on the root canvas (the seeded take is the card's current take, 1.31). */
async function readyCard() {
  const card = page.getByTestId('shots-node').getByTestId('generation-card');
  await expect(card).toBeVisible();
  await expect(card).toHaveAttribute('data-state', 'ready');
  return card;
}

/** Opens the take like the user does: focus the card, press Enter. */
async function openOverlay(): Promise<void> {
  const card = await readyCard();
  await card.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('take-overlay')).toBeVisible();
}

test('Enter on the card opens the overlay: player, prompt, model, timing, job id, attempts with the error; original toggle; Reveal; Esc closes', async () => {
  const t0 = Date.now();
  await openOverlay();
  const overlay = page.getByTestId('take-overlay');
  await expect(overlay).toBeVisible();
  await expect(overlay.getByTestId('provider-job-id')).toHaveText(JOB);
  // 13 §10 budget (< 150 ms) is measured by 1.34; here only a sanity bound on the whole open including the query.
  expect(Date.now() - t0).toBeLessThan(10_000);

  const video = overlay.locator('video');
  await expect(video).toHaveAttribute('src', `app-media://p/${projectId}/${ids.original}?v=proxy`);
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration)).toBeGreaterThan(1);
  await expect(overlay.getByText(PROMPT)).toBeVisible();
  await expect(overlay).toContainText('seedance-2.5');
  await expect(overlay).toContainText('byteplus');
  await expect(overlay).toContainText('720p');
  await expect(overlay.getByText('Submitted', { exact: true })).toBeVisible();
  await expect(overlay.getByText('Finished', { exact: true })).toBeVisible();
  await expect(overlay.getByText('Duration', { exact: true })).toBeVisible();
  await expect(overlay.getByTestId('file-location')).toHaveText(`Overlay Film/${REL}`);
  await page.screenshot({ path: SHOT('overlay-proxy.png') });

  // Attempts history, newest last, with the failed attempt's error.
  const attempts = overlay.getByTestId('attempt');
  await expect(attempts).toHaveCount(2);
  await expect(overlay.getByTestId('attempt-error')).toContainText('provider_error: The provider could not render this prompt: <url>');
  await overlay.getByTestId('attempts').scrollIntoViewIfNeeded();
  await page.screenshot({ path: SHOT('overlay-attempts.png') });

  // Proxy -> original keeps the same take and plays the original variant.
  await overlay.getByRole('button', { name: 'Original' }).click();
  await expect(video).toHaveAttribute('src', `app-media://p/${projectId}/${ids.original}?v=original`);
  await expect(overlay.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.duration)).toBeGreaterThan(1);
  await page.screenshot({ path: SHOT('overlay-original.png') });

  // Nothing in the page carries an absolute path (01 §1): the display path is project-relative.
  expect(await page.content()).not.toContain(dataDir);
  expect(await page.content()).not.toContain(projectRoot);
  // Free-form request data is filtered by the engine: no URL from the request settings or the error message.
  expect(await page.content()).not.toContain('hooks.example.com');
  expect(await page.content()).not.toContain('api.example.com');

  // aria-modal: Tab and Shift+Tab never leave the dialog.
  const inside = (): Promise<boolean> => page.evaluate(() => document.activeElement?.closest('[data-testid="take-overlay"]') !== null);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await inside()).toBe(true);
  }
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await inside()).toBe(true);
  }

  // Reveal: the engine resolves the original inside the root and main's stubbed shell.showItemInFolder is called with it.
  await overlay.getByRole('button', { name: 'Reveal' }).click();
  await expect.poll(() => revealed(app!)).toEqual([fs.realpathSync(path.join(projectRoot, REL))]);

  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __kineStore: { getState(): { ui: { overlayTakeId: string | null } } } }).__kineStore.getState().ui.overlayTakeId)).toBeNull();
});

test('double-click on the ready card opens the overlay', async () => {
  const card = await readyCard();
  await card.dblclick();
  await expect(page.getByTestId('take-overlay')).toBeVisible();
  await expect(page.getByTestId('provider-job-id')).toHaveText(JOB);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('take-overlay')).toHaveCount(0);
});

test('a take without a proxy plays the original and disables Proxy', async () => {
  const db = new Database(path.join(projectRoot, 'project.db'));
  db.pragma('busy_timeout = 5000');
  db.prepare("UPDATE asset SET state = 'deleted' WHERE role = 'proxy'").run();
  db.close();
  await openOverlay();
  const overlay = page.getByTestId('take-overlay');
  await expect(overlay.getByRole('button', { name: 'Proxy' })).toBeDisabled();
  await expect(overlay.locator('video')).toHaveAttribute('src', `app-media://p/${projectId}/${ids.original}?v=original`);
});

test('an unknown take shows a readable error with Retry, and Esc still closes', async () => {
  await setUi({ overlayTakeId: testUlid() });
  const overlay = page.getByTestId('take-overlay');
  await expect(overlay.getByRole('alert')).toContainText('unknown take');
  await expect(overlay.getByRole('button', { name: 'Retry' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(overlay).toHaveCount(0);
});
