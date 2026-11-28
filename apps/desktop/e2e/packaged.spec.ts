// GATE-PACKAGED (DL-30, Q-1-7, Q-1-25): checks a packaged build. Release fuses turn off
// EnableNodeCliInspectArguments, so Playwright cannot attach; the app runs as a plain child process.
// KINE_PACKAGED_APP = the mac `.app` bundle, or the Windows `win-unpacked/Kine.exe`. Skipped when unset
// (the ordinary `e2e` run has no packaged build).
import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { FuseState, FuseV1Options, getCurrentFuseWire } from '@electron/fuses';
import { expect, test } from '@playwright/test';

const target = process.env['KINE_PACKAGED_APP'];
test.skip(target === undefined || target === '', 'KINE_PACKAGED_APP is not set (no packaged build to check)');

const isMac = process.platform === 'darwin';
const exe = (name: string): string => (process.platform === 'win32' ? `${name}.exe` : name);

function layout(): { appPath: string; executable: string; resources: string; platform: string } {
  const appPath = path.resolve(target ?? '');
  if (isMac) {
    return {
      appPath,
      executable: path.join(appPath, 'Contents', 'MacOS', 'Kine'),
      resources: path.join(appPath, 'Contents', 'Resources'),
      platform: `darwin-${process.arch}`,
    };
  }
  return { appPath, executable: appPath, resources: path.join(path.dirname(appPath), 'resources'), platform: `win32-${process.arch}` };
}

test('bundle contains icon, migrations, licenses and samples', () => {
  const { resources } = layout();
  expect(fs.existsSync(path.join(resources, 'resources', 'icon.png'))).toBe(true);
  expect(fs.existsSync(path.join(resources, 'resources', 'samples', 'sample-script.md'))).toBe(true);
  expect(fs.existsSync(path.join(resources, 'migrations', 'app'))).toBe(true);
  expect(fs.existsSync(path.join(resources, 'migrations', 'project'))).toBe(true);
  expect(fs.existsSync(path.join(resources, 'licenses', 'fonts', 'Geist-OFL.txt'))).toBe(true);
});

test('bundled ffmpeg and ffprobe print their versions from inside the bundle', () => {
  const { resources, platform } = layout();
  const bin = path.join(resources, 'ffmpeg', platform, 'bin');
  for (const tool of ['ffmpeg', 'ffprobe']) {
    const out = execFileSync(path.join(bin, exe(tool)), ['-version'], { encoding: 'utf8' });
    expect(out).toMatch(new RegExp(`^${tool} version `));
  }
});

test('fuses read back as the release column (15 §2)', async () => {
  const { appPath } = layout();
  const wire = await getCurrentFuseWire(appPath);
  const { ENABLE, DISABLE } = FuseState;
  const expected: [FuseV1Options, FuseState][] = [
    [FuseV1Options.RunAsNode, DISABLE],
    [FuseV1Options.EnableCookieEncryption, ENABLE],
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable, DISABLE],
    [FuseV1Options.EnableNodeCliInspectArguments, DISABLE],
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, ENABLE],
    [FuseV1Options.OnlyLoadAppFromAsar, ENABLE],
    [FuseV1Options.GrantFileProtocolExtraPrivileges, DISABLE],
    [FuseV1Options.LoadBrowserProcessSpecificV8Snapshot, DISABLE],
  ];
  for (const [fuse, state] of expected) expect(wire[fuse], FuseV1Options[fuse]).toBe(state);
});

test('release build has no test hooks (Q-1-25, Q-1-26)', () => {
  const { resources } = layout();
  // asar stores file contents uncompressed: a raw byte search finds any compiled-in hook.
  const asar = fs.readFileSync(path.join(resources, 'app.asar'));
  expect(asar.includes('__kineTest')).toBe(false);
});

test('mac: ad-hoc signature verifies (codesign --verify --deep --strict)', () => {
  test.skip(!isMac, 'mac only');
  const { appPath } = layout();
  execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath], { stdio: 'pipe' });
  // codesign -d writes its report to stderr.
  const info = spawnSync('codesign', ['-dv', appPath], { encoding: 'utf8' }).stderr;
  expect(info).toContain('Signature=adhoc');
  // Hardened runtime off (DL-30): codesign prints `flags=0x2(adhoc)`, never `runtime`.
  expect(info).not.toMatch(/flags=\S+\(([^)]*,)?runtime/);
});

test('packaged app launches and creates and migrates app.db', async () => {
  const { executable } = layout();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-packaged-'));
  const env: NodeJS.ProcessEnv = { ...process.env, KINE_USER_DATA: dataDir };
  for (const k of ['ELECTRON_RUN_AS_NODE', 'ELECTRON_RENDERER_URL', 'KINE_TEST_MODE']) delete env[k];
  let log = '';
  const child: ChildProcess = spawn(executable, ['--remote-debugging-port=0'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout?.on('data', (d: Buffer) => (log += d.toString()));
  child.stderr?.on('data', (d: Buffer) => (log += d.toString()));
  let exited: number | null | undefined;
  child.on('exit', (code) => (exited = code));
  try {
    const dbPath = path.join(dataDir, 'app.db');
    await expect
      .poll(
        () => {
          if (exited !== undefined) return `exited ${String(exited)}`;
          if (!fs.existsSync(dbPath)) return 'no app.db';
          try {
            const db = new DatabaseSync(dbPath, { readOnly: true });
            try {
              const rows = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
              return rows.some((r) => r.name === '__drizzle_migrations') && rows.length > 2 ? 'migrated' : 'empty';
            } finally {
              db.close();
            }
          } catch {
            return 'unreadable';
          }
        },
        { timeout: 45_000, intervals: [500], message: 'app.db not created and migrated by the packaged app' },
      )
      .toBe('migrated');
    // A window loaded: Chromium's own debugging endpoint (not the Node inspector the fuse disables) lists
    // a page at the app origin. Port 0 = ephemeral; Chromium writes it to <userData>/DevToolsActivePort.
    let pageUrls: string[] = [];
    await expect
      .poll(
        async () => {
          try {
            const port = fs.readFileSync(path.join(dataDir, 'DevToolsActivePort'), 'utf8').split('\n')[0];
            const list = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; url: string }[];
            pageUrls = list.filter((t) => t.type === 'page').map((t) => t.url);
          } catch {
            pageUrls = [];
          }
          return pageUrls;
        },
        { timeout: 30_000, intervals: [500], message: 'no window loaded app://kine/ in the packaged app' },
      )
      .toContain('app://kine/index.html');
    expect(exited).toBeUndefined();
  } catch (e) {
    throw new Error(`${String(e)}\npackaged app output:\n${log}`);
  } finally {
    if (exited === undefined) child.kill();
    await new Promise((r) => setTimeout(r, 1000));
    if (exited === undefined) child.kill('SIGKILL');
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
