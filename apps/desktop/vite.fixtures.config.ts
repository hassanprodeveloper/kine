// Fixture server (DL-48, MIGRATION.md §3 loop): the renderer alone in a browser, no Electron, no engine.
// `?fixture=<name>` renders a screen with static reference data for shot.mjs / diff.mjs and tests/behavior.
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { DESIGN_DIR, devCsp } from './electron.vite.config';

export const FIXTURE_PORT = 5180;

export default defineConfig({
  root: 'src/renderer',
  define: { __KINE_TEST_MODE__: 'true' },
  resolve: { alias: { '@design': DESIGN_DIR } },
  plugins: [react(), devCsp()],
  server: { port: FIXTURE_PORT, strictPort: true },
});
