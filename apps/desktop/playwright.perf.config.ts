import { defineConfig } from '@playwright/test';

// Perf baseline (Task 1.34, Q-1-106): `pnpm --filter @kine/desktop e2e:perf`. The default config ignores e2e/perf.
export default defineConfig({
  testDir: './e2e/perf',
  testMatch: '**/*.spec.ts', // the vitest *.test.ts files in this folder are not Playwright specs
  testIgnore: process.env['KINE_SOAK_MINUTES'] ? [] : '**/soak.spec.ts', // soak.yml sets KINE_SOAK_MINUTES; e2e:perf never runs the soak
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
});
