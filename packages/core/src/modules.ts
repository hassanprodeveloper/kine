// Engine composition without a shared edit point (DL-22, Q-1-21).
// Providing modules augment EngineServices by declaration merging:
//   declare module '../modules' { interface EngineServices { appDb: AppDb } }
import type { HostPorts, Paths } from './host/ports';
// Parent-owned service declarations (services.d.ts) must be visible wherever EngineServices is (Q-1-83).
import type {} from './services';

// eslint-disable-next-line @typescript-eslint/no-empty-object-type -- augmented per providing module (Q-1-21)
export interface EngineServices {}

export interface EngineContext {
  readonly paths: Paths;
  readonly host: HostPorts;
  /** nativeBinding: absolute path of better_sqlite3.node for unpackaged Electron runs (Q-1-2); undefined under Node/vitest and packaged builds. */
  readonly boot: { devFlags: string[]; testMode: boolean; nativeBinding?: string; /** app version for `.kine/lock` (10 §1; Q-1-77), from main's `app.getVersion()` */ appVersion?: string };
  now(): number;
  get<K extends keyof EngineServices>(k: K): EngineServices[K];
  provide<K extends keyof EngineServices>(k: K, v: EngineServices[K]): void;
  has(k: keyof EngineServices): boolean;
}

export interface EngineModule {
  id: string;
  dependsOn?: string[];
  init(ctx: EngineContext): void | Promise<void>;
  start?(ctx: EngineContext): void | Promise<void>;
  stop?(ctx: EngineContext): void | Promise<void>;
}

export const defineModule = (m: EngineModule): EngineModule => m;
