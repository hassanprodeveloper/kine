// Onboarding steps 3-6 (1.15b) against the local fake provider (Q-1-35). Needs a KINE_TEST_MODE=1 build (Q-1-26).
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { kineQuery, testUlid, type ResultEnvelope } from './helpers/kine-page';

const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const FAKE_PROVIDER = path.resolve('../../tooling/fake-provider/server.mjs');
const SHOTS = path.resolve('test-results/ui');
const VALID_KEY = 'test-valid-abcd1234';
const INVALID_KEY = 'not-a-valid-key-0000';

let provider: ChildProcess;
let baseUrl: string;
let app: ElectronApplication | undefined;
let page: Page;
let dataDir: string;
let root: string;

test.beforeAll(async () => {
  // process.execPath, not `node` by name (no PATH lookup, works on Windows). Output is forwarded so a start-up
  // failure shows its cause in the test log.
  provider = spawn(process.execPath, [FAKE_PROVIDER], { stdio: ['ignore', 'pipe', 'pipe'] });
  provider.stderr?.on('data', (d: Buffer) => process.stderr.write(`[fake-provider] ${d.toString()}`));
  baseUrl = await new Promise<string>((resolve, reject) => {
    let buf = '';
    provider.stdout?.on('data', (d: Buffer) => {
      process.stdout.write(`[fake-provider] ${d.toString()}`);
      buf += d.toString();
      const m = /LISTENING (\d+)/.exec(buf);
      if (m) resolve(`http://127.0.0.1:${m[1]}/api/v3`);
    });
    provider.once('error', (e) => reject(new Error(`fake provider failed to spawn (${process.execPath} ${FAKE_PROVIDER}): ${e.message}`)));
    provider.once('exit', (code, signal) => reject(new Error(`fake provider exited early (code ${String(code)}, signal ${String(signal)}); stdout so far: ${JSON.stringify(buf)}`)));
  });
});

test.afterAll(() => {
  provider.removeAllListeners('exit');
  provider.kill();
});

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'onbp-'));
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kine-onbp-')));
  fs.mkdirSync(SHOTS, { recursive: true });
});

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(root, { recursive: true, force: true });
});

async function launch(): Promise<void> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  app = await electron.launch({
    args: ['out/main/index.js'],
    env: {
      ...env,
      KINE_USER_DATA: dataDir,
      KINE_FAKE_CLAUDE_SCENARIO: 'ok',
      KINE_TEST_BYTEPLUS_BASE_URL: baseUrl,
      KINE_TEST_PROJECTS_ROOT: root,
    },
  });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  await expect.poll(async () => (await kineQuery(page, 'app.snapshot', {}).catch(() => ({ ok: false }))).ok).toBe(true);
}

async function kineCommand(type: string, payload: unknown): Promise<ResultEnvelope> {
  const id = testUlid();
  return page.evaluate(
    ({ id, type, payload }) =>
      new Promise<ResultEnvelope>((resolve) => {
        const w = window as unknown as { kine: { post(m: unknown): void; onMessage(cb: (m: unknown) => void): () => void } };
        const off = w.kine.onMessage((m) => {
          const r = m as ResultEnvelope;
          if (r.kind === 'result' && r.id === id) {
            off();
            resolve(r);
          }
        });
        w.kine.post({ kind: 'command', id, clientId: 'local-desktop', stream: 'app', type, payload, sentAt: Date.now() });
      }),
    { id, type, payload },
  );
}

async function shot(name: string): Promise<void> {
  await page.screenshot({ path: path.join(SHOTS, `onboarding-${name}.png`) });
}

async function toProviders(): Promise<void> {
  expect((await kineCommand('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  await page.getByRole('button', { name: 'Continue' }).click(); // welcome
  await expect(page.locator('[data-step="providers"]')).toBeVisible(); // cli signed in, auto-advance
}

async function testKey(key: string): Promise<void> {
  await page.getByLabel('BytePlus API key').fill(key);
  await page.locator('[data-action="test-key"]').click();
}

const status = () => page.locator('[data-provider="byteplus"] [data-testid="key-status"]');

test('wizard steps 3-6: key test, defaults, storage, first project, relaunch skips onboarding', async () => {
  await launch();
  await toProviders();

  // Step 3: an invalid key reports invalid; a valid one reports valid and shows only the last 4.
  await expect(page.locator('[data-provider="kling"]')).toHaveAttribute('aria-disabled', 'true');
  await shot('providers-empty');
  await testKey(INVALID_KEY);
  await expect(status()).toHaveAttribute('data-status', 'invalid');
  await expect(page.getByTestId('key-mask')).toHaveText('••••0000');

  await testKey(VALID_KEY);
  await expect(status()).toHaveAttribute('data-status', 'valid');
  await expect(page.getByTestId('key-mask')).toHaveText('••••1234');
  await expect(page.getByLabel('BytePlus API key')).toHaveValue('');
  expect(await page.content()).not.toContain(VALID_KEY);
  expect(await page.locator('body').innerText()).not.toContain(VALID_KEY);
  await shot('providers');

  // A key under 12 characters is accepted by the provider but has no last 4 (Q-1-76).
  await testKey('test-valid');
  await expect(status()).toHaveAttribute('data-status', 'valid');
  await expect(page.getByTestId('key-mask')).toHaveText('••••');
  await testKey(VALID_KEY);
  await expect(page.getByTestId('key-mask')).toHaveText('••••1234');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Step 4: Seedance 2.5 as the video model (+ Seedream 5.5 as the image model, 2.05) and only its manifest fields, with their defaults.
  const step4 = page.locator('[data-step="models"]');
  await expect(step4).toBeVisible();
  await expect(page.getByLabel('Video model')).toHaveValue('seedance-2.5');
  await expect(page.getByLabel('Video model').locator('option')).toHaveText(['Seedance 2.5']);
  await expect(page.getByLabel('Image model')).toHaveValue('seedream-5.5');
  await expect(page.getByLabel('Image model').locator('option')).toHaveText(['Seedream 5.5']);
  await expect(page.locator('[data-testid="model-params"]')).toHaveAttribute('data-model', 'seedance-2.5');
  await expect(page.getByLabel('Aspect ratio')).toHaveValue('16:9');
  await expect(page.getByLabel('Resolution', { exact: true })).toHaveValue('720p');
  await expect(page.getByLabel('Duration (s)')).toHaveValue('4');
  await expect(page.getByLabel(/Make drafts first/)).not.toBeChecked();
  await expect(step4).not.toContainText(/Watermark|Output format|Return last frame|Execution expiry/);
  await page.getByLabel('Resolution', { exact: true }).selectOption('1080p');
  await shot('models');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Step 5: the folder comes from KINE_TEST_PROJECTS_ROOT (the native dialog cannot be driven); free space is measured.
  await expect(page.locator('[data-step="storage"]')).toBeVisible();
  // The default folder is measured without a pick (Q-1-101).
  await expect(page.getByTestId('free-space')).toContainText('Free space:');
  await expect(page.getByTestId('projects-root')).toContainText('Default location');
  await page.locator('[data-action="choose-folder"]').click();
  await expect(page.getByTestId('projects-root')).toHaveText(root);
  await expect(page.getByTestId('free-space')).toContainText('Free space:');
  await shot('storage');
  await page.getByRole('button', { name: 'Continue' }).click();

  // Step 6: Blank project creates the project and leaves onboarding.
  await expect(page.locator('[data-step="done"]')).toBeVisible();
  await shot('done');
  await page.locator('[data-action="create-blank"]').click();
  await expect(page.locator('[data-screen="onboarding"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Home' })).toBeVisible(); // project screen sidebar
  expect(fs.readdirSync(root).length).toBe(1);

  const snap = await kineQuery(page, 'app.snapshot', {});
  const data = snap.data as { settings: Record<string, unknown> & { defaults: Record<string, unknown> }; providers: Array<{ provider: string; last4: string | null; status: string }> };
  expect(data.settings['onboarding.completedAt']).toEqual(expect.any(Number));
  expect(data.settings['projectsRoot']).toBe(root);
  expect(data.settings.defaults).toMatchObject({ videoModel: 'seedance-2.5', aspect: '16:9', resolution: '1080p', duration: 4 });
  expect(data.providers).toEqual([expect.objectContaining({ provider: 'byteplus', last4: '1234', status: 'valid' })]);
  expect(JSON.stringify(data)).not.toContain(VALID_KEY);

  // Relaunch: onboarding is done, the app lands on Home.
  await app?.close();
  await launch();
  await expect(page.locator('[data-screen="home"]')).toBeVisible();
  await expect(page.locator('[data-screen="onboarding"]')).toHaveCount(0);
});
