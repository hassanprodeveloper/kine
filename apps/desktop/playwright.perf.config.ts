import { defineConfig } from '@playwright/test';

// Perf baseline (Task 1.34, Q-1-106): `pnpm --filter @kine/desktop e2e:perf`. The default config ignores e2e/perf.
export default defineConfig({
  testDir: './e2e/perf',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
});
