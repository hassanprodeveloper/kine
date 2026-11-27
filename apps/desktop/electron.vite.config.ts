import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Q-1-26: compile-time test flag, true only for KINE_TEST_MODE=1 builds (main + engine bundle).
const testMode = process.env['KINE_TEST_MODE'] === '1';

export default defineConfig({
  main: {
    define: { __KINE_TEST_MODE__: JSON.stringify(testMode) },
    build: {
      // Workspace packages ship TypeScript source: bundle them. Native modules stay external (Q-1-2).
      externalizeDeps: { exclude: ['@kine/core', '@kine/schema'] },
      rollupOptions: { external: ['better-sqlite3'] },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: { output: { format: 'cjs' } },
    },
  },
  renderer: {
    plugins: [react()],
  },
});
