import { defineConfig } from '@playwright/test';

// Behavior tests (DL-48): one spec per behavior-and-motion.md ID, named `<ID>-<what>.spec.ts`.
// Fixture specs drive the real renderer components in Chromium against `pnpm fixtures`.
const PORT = Number(process.env['FIXTURE_PORT'] ?? 5180);

export default defineConfig({
  testDir: './tests/behavior',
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
