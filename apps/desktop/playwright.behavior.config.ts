import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// Behavior tests (DL-48): one spec per behavior-and-motion.md ID, named `<ID>-<what>.spec.ts`.
// Fixture specs drive the real renderer components in Chromium against `pnpm fixtures`.
// App-launching specs (a file that imports `./live-app` or `_electron` from `playwright` or `@playwright/test`) start
// Electron, so they go in `testIgnore`, found from the sources at config load (no hand-kept list). Their tests live in
// files named `<ID>-<slug>.app.spec.ts` (or a whole file such as `C7-live-lod-script-scenes.spec.ts`), never next to
// fixture tests. `KINE_LIVE_APP=1` empties the ignore list.
const BEHAVIOR_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tests', 'behavior');
const LAUNCHES_APP = /from\s+['"]\.\/live-app(?:\.ts)?['"]|import\s*\{[^}]*\b_electron\b[^}]*\}\s*from\s*['"](?:playwright|@playwright\/test)['"]/;
const appLaunchingSpecs =
  process.env['KINE_LIVE_APP'] === '1'
    ? []
    : fs
        .readdirSync(BEHAVIOR_DIR)
        .filter((f) => f.endsWith('.spec.ts') && LAUNCHES_APP.test(fs.readFileSync(path.join(BEHAVIOR_DIR, f), 'utf8')))
        .map((f) => `**/${f}`);

const PORT = Number(process.env['FIXTURE_PORT'] ?? 5180);

export default defineConfig({
  testDir: './tests/behavior',
  testIgnore: appLaunchingSpecs,
  timeout: 30_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, viewport: { width: 1440, height: 900 }, colorScheme: 'dark' },
  webServer: {
    command: 'pnpm fixtures',
    url: `http://localhost:${PORT}/?fixture=`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
