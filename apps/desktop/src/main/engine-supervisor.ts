// Engine supervisor (01 §1 "Engine crash", DL-12): forks the engine, restarts it on exit
// (max 3 restarts in 60 s, then onFatal) and brokers one MessagePort per window to it.
import { isAppOrigin } from './security';

/** Subset of Electron's UtilityProcess the supervisor uses. */
export interface EngineChild {
  readonly pid: number | undefined;
  postMessage(message: unknown, transfer?: unknown[]): void;
  kill(): boolean;
  on(event: 'exit', listener: (code: number) => void): unknown;
  /** The engine's `parentPort.postMessage` (host RPC, Q-1-29). */
  on(event: 'message', listener: (message: unknown) => void): unknown;
}

/** Subset of Electron's MessageChannelMain. */
export interface PortChannel<P = unknown> {
  port1: P;
  port2: P;
}

export interface SupervisorDeps<P = unknown> {
  fork(): EngineChild;
  /** First message sent to every freshly forked engine (Paths etc., 01 §3 "from main at fork"). */
  initMessage(): unknown;
  createChannel(): PortChannel<P>;
  now?(): number;
  /** Restarts allowed inside `windowMs` (default 3). */
  maxRestarts?: number;
  /** Default 60_000. */
  windowMs?: number;
}

export class EngineSupervisor<P = unknown> {
  private child: EngineChild | null = null;
  private stopped = true;
  private exits: number[] = [];
  private readonly restartListeners = new Set<() => void>();
  private readonly fatalListeners = new Set<() => void>();
  private readonly downListeners = new Set<() => void>();
  private readonly messageListeners = new Set<(m: unknown) => void>();
  private readonly now: () => number;
  private readonly maxRestarts: number;
  private readonly windowMs: number;

  constructor(private readonly deps: SupervisorDeps<P>) {
    this.now = deps.now ?? Date.now;
    this.maxRestarts = deps.maxRestarts ?? 3;
    this.windowMs = deps.windowMs ?? 60_000;
  }

  get pid(): number | undefined {
    return this.child?.pid;
  }

  start(): void {
    this.stopped = false;
    this.spawn();
  }

  stop(): void {
    this.stopped = true;
    const c = this.child;
    this.child = null;
    c?.kill();
  }

  /** Kills the current engine; the exit handler restarts it (test hook, Q-1-25). */
  kill(): void {
    this.child?.kill();
  }

  /** Messages the engine posts to main over its parentPort (host RPC, Q-1-29). */
  onMessage(cb: (m: unknown) => void): () => void {
    this.messageListeners.add(cb);
    return () => this.messageListeners.delete(cb);
  }

  /** Posts a plain message to the current engine; dropped while it is down. */
  post(message: unknown): void {
    this.child?.postMessage(message);
  }

  /** Called after each automatic restart, once the new engine is up (re-broker ports here). */
  onRestart(cb: () => void): () => void {
    this.restartListeners.add(cb);
    return () => this.restartListeners.delete(cb);
  }

  /** Called whenever the engine exits unexpectedly (before any restart): ports to it are dead. */
  onDown(cb: () => void): () => void {
    this.downListeners.add(cb);
    return () => this.downListeners.delete(cb);
  }

  /** Called when the restart cap is exceeded; the engine stays down. */
  onFatal(cb: () => void): () => void {
    this.fatalListeners.add(cb);
    return () => this.fatalListeners.delete(cb);
  }

  /** New channel: one end goes to the engine, the other is returned for a window. Null while the engine is down. */
  portForWindow(): P | null {
    if (this.child === null) return null;
    const { port1, port2 } = this.deps.createChannel();
    this.child.postMessage({ type: 'port' }, [port1]);
    return port2;
  }

  private spawn(): void {
    const child = this.deps.fork();
    this.child = child;
    child.postMessage(this.deps.initMessage());
    child.on('message', (m) => {
      if (this.child !== child) return;
      for (const cb of [...this.messageListeners]) cb(m);
    });
    child.on('exit', () => {
      if (this.child !== child) return; // superseded or stopped
      this.child = null;
      if (this.stopped) return;
      for (const cb of [...this.downListeners]) cb();
      const t = this.now();
      this.exits = this.exits.filter((e) => t - e < this.windowMs);
      this.exits.push(t);
      if (this.exits.length > this.maxRestarts) {
        this.stopped = true;
        for (const cb of [...this.fatalListeners]) cb();
        return;
      }
      this.spawn();
      for (const cb of [...this.restartListeners]) cb();
    });
  }
}

/** Subset of WebContents the broker needs. */
export interface BrokerTarget<P = unknown> {
  getURL(): string;
  isDestroyed(): boolean;
  postMessage(channel: string, message: unknown, transfer?: P[]): void;
}

export const PORT_CHANNEL = 'kine:port';
export const PORT_LOST_CHANNEL = 'kine:port-lost';
/** V15-T07: sent to every window when the restart cap is exceeded; the renderer shows the "Engine stopped" screen. */
export const ENGINE_FATAL_CHANNEL = 'kine:engine-fatal';
/** V15-T07: renderer asks main to relaunch the app (`app.relaunch()` + `app.exit(0)`). */
export const RELAUNCH_CHANNEL = 'kine:relaunch';

/** C-13: main accepts the `relaunch` message only after the engine went fatal. */
export function createRelaunchGate(): { markFatal(): void; allow(): boolean } {
  let fatal = false;
  return {
    markFatal: () => {
      fatal = true;
    },
    allow: () => fatal,
  };
}

/** Sends the fatal notice to every live window. */
export function broadcastEngineFatal(windows: Array<{ isDestroyed(): boolean; webContents: { send(channel: string): void } }>): void {
  for (const w of windows) if (!w.isDestroyed()) w.webContents.send(ENGINE_FATAL_CHANNEL);
}

/**
 * Hands the engine port to a window only when its current URL is the app's own origin
 * (03 §6 "Sender check", 12 §3). Returns whether a port was posted.
 */
export function brokerPort<P>(
  target: BrokerTarget<P>,
  supervisor: Pick<EngineSupervisor<P>, 'portForWindow'>,
  devUrl?: string,
): boolean {
  if (target.isDestroyed()) return false;
  if (!isAppOrigin(target.getURL(), devUrl)) return false;
  const port = supervisor.portForWindow();
  if (port === null) return false;
  target.postMessage(PORT_CHANNEL, null, [port]);
  return true;
}
