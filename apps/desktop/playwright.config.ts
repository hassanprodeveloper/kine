import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // Perf specs run through `pnpm e2e:perf` (playwright.perf.config.ts), Q-1-106.
  testIgnore: '**/e2e/perf/**',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
});
