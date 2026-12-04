// Host ports the engine depends on (01-architecture §3). Implemented by apps/desktop.
import type { NotificationRaised } from '@kine/schema';
export interface Paths {
  readonly userData: string;
  readonly projectsRoot: string;
  /** DL-95 (2): the old `@kine/desktop` folder; registry paths under it that no longer exist resolve under `userData`. */
  readonly legacyUserData?: string;
  /** DL-101 (1): the OS Videos folder, seeded into `lastExportDir` on first start; absent when the host cannot resolve it. */
  readonly videos?: string;
  readonly resources: string;
  readonly temp: string;
  /** Root holding `app/` and `project/` migration folders: repo `migrations/` in dev/test, `<resources>/migrations` packaged (Q-1-39, Q-1-56). */
  readonly migrations: string;
}

export interface Clock {
  now(): number;
}

export interface Timers {
  setTimeout(cb: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface SpawnOptions {
  cwd?: string;
  env?: Record<string, string>;
  stdin?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onStdout?(chunk: string): void;
  onStderr?(chunk: string): void;
  /** win32 only: pass args to the child unquoted (Node `windowsVerbatimArguments`); used solely by the `cmd.exe /d /s /c` wrapper (Q-1-70). */
  windowsVerbatimArguments?: boolean;
  /** Called once with the child pid right after spawn (e.g. to lower priority on Windows, 07 §10; Q-1-97). */
  onSpawn?(pid: number): void;
}

export interface SpawnResult {
  code: number | null;
  signal: string | null;
  stdout: string;
  stderr: string;
  pid?: number;
}

export interface ProcessRunner {
  spawn(file: string, args: string[], opts: SpawnOptions): Promise<SpawnResult>;
}

export type SecretKind = 'api_key' | 'access_key' | 'secret_key';

export interface SecretStore {
  get(provider: string, kind: SecretKind): Promise<string | null>;
}

export interface Notifier {
  /** Engine -> main `notify` RPC; the desktop shows it only while the window is in the background (13 §12). */
  notify(e: NotificationRaised): void;
}

export interface JobsPort {
  /** Engine -> main `jobs.inFlight` RPC (V15-T05): the number of running attempts, sent on every change. */
  inFlight(count: number): void;
}

export interface Transport {
  onMessage(cb: (m: unknown) => void): () => void;
  post(m: unknown): void;
  onReset(cb: () => void): () => void;
}

export interface HostPorts {
  process: ProcessRunner;
  clock: Clock;
  timers: Timers;
  transport?: Transport;
  notifier?: Notifier;
  jobs?: JobsPort;
}
