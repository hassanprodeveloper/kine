import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import type { Plugin } from 'vite';

// Q-1-26: compile-time test flag, true only for KINE_TEST_MODE=1 builds (main + engine bundle).
const testMode = process.env['KINE_TEST_MODE'] === '1';

// DL-48: the read-only design handoff; the renderer imports its tokens.css and bundle.css once (main.tsx).
export const DESIGN_DIR = fileURLToPath(new URL('../../docs/kine-system-design-handoff/design', import.meta.url));

// Q-1-38 (PL-7): in `pnpm dev` only, relax the renderer CSP for HMR. The build and the app:// header
// keep the exact 12 §3 string.
export function devCsp(): Plugin {
  return {
    name: 'kine-dev-csp',
    apply: 'serve',
    transformIndexHtml(html, ctx) {
      const cfg = ctx.server?.config.server;
      const origin = ctx.server?.resolvedUrls?.local[0]?.replace(/\/$/, '') ?? `http://localhost:${cfg?.port ?? 5173}`;
      const ws = origin.replace(/^http/, 'ws');
      return html
        .replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")
        .replace("connect-src 'self'", `connect-src 'self' ${origin} ${ws}`);
    },
  };
}

export default defineConfig({
  main: {
    define: { __KINE_TEST_MODE__: JSON.stringify(testMode) },
    build: {
      // Workspace packages ship TypeScript source: bundle them. Native modules stay external (Q-1-2).
      externalizeDeps: { exclude: ['@kine/core', '@kine/schema'] },
      rollupOptions: {
        // E8-T01c: onnxruntime-node is a native addon (like better-sqlite3) and stays external.
        external: ['better-sqlite3', 'onnxruntime-node'],
        // The transcription worker entry is emitted beside the main bundle as out/main/transcribe-worker.js (a worker_threads Worker loads a file).
        input: {
          index: fileURLToPath(new URL('./src/main/index.ts', import.meta.url)),
          'transcribe-worker': fileURLToPath(new URL('../../packages/core/src/transcribe/worker.ts', import.meta.url)),
        },
      },
    },
  },
  preload: {
    build: {
      externalizeDeps: false,
      rollupOptions: { output: { format: 'cjs' } },
    },
  },
  renderer: {
    define: { __KINE_TEST_MODE__: JSON.stringify(testMode) },
    resolve: { alias: { '@design': DESIGN_DIR } },
    plugins: [react(), devCsp()],
  },
});
