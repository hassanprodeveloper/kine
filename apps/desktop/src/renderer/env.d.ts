/// <reference types="vite/client" />
import type { ClientPort } from '@kine/schema/client';

declare global {
  interface Window {
    /** Preload bridge (03 §6): post / onMessage / onPortReset, plus `getPathForFile` for dropped files (A-56; absent in fixtures). */
    kine: ClientPort & { getPathForFile?(file: File): string; onEngineFatal?(cb: () => void): () => void; relaunch?(): void };
  }
}
