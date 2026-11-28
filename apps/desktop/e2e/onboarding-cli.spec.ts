import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { kineQuery, testUlid, type ResultEnvelope } from './helpers/kine-page';

// A `.mjs` path: test builds run it through node on every platform (Q-1-113), so Windows never needs the `.cmd` shim
// (DL-39 makes that detect-only) or an extensionless POSIX script.
const FAKE_CLAUDE = path.resolve('../../tooling/fake-claude/claude.mjs');
const SHOTS = path.resolve('test-results/ui');

let app: ElectronApplication | undefined;
let page: Page;
let dataDir: string;
let work: string;

function launchEnv(extra: Record<string, string>): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  return { ...env, KINE_USER_DATA: dataDir, KINE_DEV_FLAGS: 'thinPath', ...extra };
}

async function launch(extra: Record<string, string> = {}): Promise<void> {
  app = await electron.launch({ args: ['out/main/index.js'], env: launchEnv(extra) });
  page = await app.firstWindow();
  await page.waitForLoadState('domcontentloaded');
  // The engine answers once app.db is open and migrated.
  await expect.poll(async () => (await kineQuery(page, 'app.snapshot', {}).catch(() => ({ ok: false }))).ok).toBe(true);
}

/** Posts a command through `window.kine` (the same envelope the KineClient builds). */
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

const fakeCalls = (log: string): string[][] =>
  fs.existsSync(log)
    ? fs
        .readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => (JSON.parse(l) as { argv: string[] }).argv)
    : [];
const authCalls = (log: string): number => fakeCalls(log).filter((a) => a[0] === 'auth' && a[1] === 'status').length;

async function shot(name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `onboarding-${name}.png`) });
}

async function enterCliStep(): Promise<void> {
  await expect(page.locator('[data-step="welcome"]')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-step="cli"]')).toBeVisible();
}

test.beforeEach(() => {
  const base = path.resolve('.kine-test-data');
  fs.mkdirSync(base, { recursive: true });
  dataDir = fs.mkdtempSync(path.join(base, 'onb-'));
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-onb-'));
});

test.afterEach(async () => {
  await app?.close();
  app = undefined;
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
});

test('first run shows Welcome; app.db was created and migrated at engine start', async () => {
  await launch();
  await expect(page.locator('[data-screen="onboarding"]')).toBeVisible();
  await expect(page.locator('[data-step="welcome"]')).toBeVisible();
  await expect(page.getByText('Kine authors')).toBeVisible();
  await shot('welcome');

  const db = path.join(dataDir, 'app.db');
  expect(fs.existsSync(db)).toBe(true);
  const wal = `${db}-wal`;
  const bytes = Buffer.concat([fs.readFileSync(db), fs.existsSync(wal) ? fs.readFileSync(wal) : Buffer.alloc(0)]).toString('latin1');
  expect(bytes.startsWith('SQLite format 3')).toBe(true);
  expect(bytes).toContain('command_log');
  expect(bytes).toContain('__drizzle_migrations');
});

test('signed in: green state, then auto-advances', async () => {
  const log = path.join(work, 'fake.log');
  await launch({ KINE_FAKE_CLAUDE_SCENARIO: 'ok', KINE_FAKE_CLAUDE_LOG: log });
  expect((await kineCommand('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  await enterCliStep();
  await expect(page.locator('[data-cli-state="signed_in"]')).toBeVisible();
  await expect(page.getByText('Signed in')).toBeVisible();
  await shot('cli-signed-in');
  await expect(page.locator('[data-step="providers"]')).toBeVisible();
  await expect(page.locator('[data-step="providers"]')).toHaveAttribute('data-llm', 'on');
});

test('signed out: open-terminal issues llm.openLogin, Recheck re-runs llm.detect, Skip advances with LLM off', async () => {
  const log = path.join(work, 'fake.log');
  // No real Terminal in CI: a PATH shim named `open` records its args instead (08 §2 spawns `open -a Terminal <file>`).
  const bin = path.join(work, 'bin');
  const openLog = path.join(work, 'open.log');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'open'), `#!/bin/sh\necho "$@" >> "${openLog}"\n`, { mode: 0o755 });
  const mac = process.platform === 'darwin';
  await launch({
    KINE_FAKE_CLAUDE_SCENARIO: 'signed-out',
    KINE_FAKE_CLAUDE_LOG: log,
    ...(mac ? { PATH: `${bin}${path.delimiter}${process.env['PATH'] ?? ''}` } : {}),
  });
  // fake-claude has no `help/signed-out` fixture (Q-1-49 keys help by scenario), so --help/--version run as `ok`.
  const wrapper = path.join(work, 'claude-signed-out.mjs');
  fs.writeFileSync(
    wrapper,
    `import { spawnSync } from 'node:child_process';
const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };
if (['--help', '--version'].includes(process.argv[2])) env.KINE_FAKE_CLAUDE_SCENARIO = 'ok';
const r = spawnSync(process.execPath, [${JSON.stringify(FAKE_CLAUDE)}, ...process.argv.slice(2)], { env, stdio: 'inherit' });
process.exit(r.status ?? 1);
`,
  );
  expect((await kineCommand('llm.setPath', { path: wrapper })).ok).toBe(true);
  await enterCliStep();
  await expect(page.locator('[data-cli-state="signed_out"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Open terminal running claude' })).toBeVisible();
  await shot('cli-signed-out');

  // No real terminal in CI: macOS has a PATH `open` shim; elsewhere the click would open a real console window.
  if (mac) {
    await page.getByRole('button', { name: 'Open terminal running claude' }).click();
    await expect.poll(() => fs.existsSync(openLog) && fs.readFileSync(openLog, 'utf8')).toMatch(/-a Terminal .*claude-login-\d+\.command/);
  }

  const before = authCalls(log);
  await page.getByRole('button', { name: 'Recheck' }).click();
  await expect.poll(() => authCalls(log)).toBeGreaterThan(before);

  await page.locator('[data-action="skip"]').click();
  await expect(page.locator('[data-step="providers"]')).toHaveAttribute('data-llm', 'off');
});

test('not installed: install commands + Copy + Recheck', async () => {
  test.skip(process.platform !== 'darwin', 'login-shell stub (SHELL=/usr/bin/false) is the macOS recipe');
  const home = path.join(work, 'home');
  fs.mkdirSync(home);
  const missing = path.join(work, 'does-not-exist', 'claude');
  await launch({ SHELL: '/usr/bin/false', HOME: home });
  const known = ['/opt/homebrew/bin/claude', '/usr/local/bin/claude'].filter((p) => fs.existsSync(p));
  test.skip(known.length > 0, `a real claude exists at ${known.join(', ')}; detection would find it`);
  expect((await kineCommand('llm.setPath', { path: missing })).ok).toBe(true);
  await enterCliStep();
  await expect(page.locator('[data-cli-state="not_installed"]')).toBeVisible();
  await expect(page.getByText('curl -fsSL https://claude.ai/install.sh | bash')).toBeVisible();
  await expect(page.getByText('npm install -g @anthropic-ai/claude-code@latest')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recheck' })).toBeVisible();
  await shot('cli-not-installed');

  // Recheck re-runs llm.detect: the state follows a fixed install.
  expect((await kineCommand('llm.setPath', { path: FAKE_CLAUDE })).ok).toBe(true);
  await page.getByRole('button', { name: 'Recheck' }).click();
  await expect(page.locator('[data-cli-state="signed_out"], [data-cli-state="signed_in"]')).toBeVisible();
});

test('unsupported version: older claude shows the reason and Recheck', async () => {
  const old = path.join(work, 'claude-old.mjs');
  fs.writeFileSync(old, "console.log('2.0.0 (Claude Code)');\n");
  await launch();
  expect((await kineCommand('llm.setPath', { path: old })).ok).toBe(true);
  await enterCliStep();
  await expect(page.locator('[data-cli-state="unsupported_version"]')).toBeVisible();
  await expect(page.getByText('Unsupported version')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recheck' })).toBeVisible();
  await shot('cli-unsupported-version');
});
