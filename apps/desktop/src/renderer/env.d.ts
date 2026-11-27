/// <reference types="vite/client" />
import type { ClientPort } from '@kine/schema/client';

declare global {
  interface Window {
    /** Preload bridge (03 §6): exactly post / onMessage / onPortReset. */
    kine: ClientPort;
  }
}
