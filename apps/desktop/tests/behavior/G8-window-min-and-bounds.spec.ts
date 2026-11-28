import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { _electron as electron, type ElectronApplication } from 'playwright';

// G8: window minimum 1100 by 700; size and position are remembered. Launches the BUILT app (`pnpm build`).
function cleanEnv(): Record<string, string> {
  const env = { ...process.env } as Record<string, string>;
  delete env['ELECTRON_RENDERER_URL'];
  return env;
}

let dataDir: string;

async function launch(): Promise<ElectronApplication> {
  const app = await electron.launch({ args: ['out/main/index.js'], env: { ...cleanEnv(), KINE_USER_DATA: dataDir } });
  await (await app.firstWindow()).waitForLoadState('domcontentloaded');
  return app;
}

test.beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kine-g8-'));
});

test.afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('G8 the window minimum is 1100 by 700', async () => {
  const app = await launch();
  try {
    const min = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getMinimumSize());
    expect(min).toEqual([1100, 700]);
  } finally {
    await app.close();
  }
});

test('G8 size and position survive a relaunch', async () => {
  const target = { x: 120, y: 100, width: 1300, height: 820 };
  const first = await launch();
  const set = await first.evaluate(({ BrowserWindow }, b) => {
    const win = BrowserWindow.getAllWindows()[0]!;
    win.setBounds(b);
    return win.getBounds();
  }, target);
  expect(set).toEqual(target);
  await first.close();

  const second = await launch();
  try {
    const bounds = await second.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getBounds());
    expect(bounds).toEqual(target);
  } finally {
    await second.close();
  }
});
