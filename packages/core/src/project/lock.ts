// Project open lock (10 §9): `.kine/lock` JSON, heartbeat every 30 s (atomic write).
import { readFileSync, rmSync } from 'node:fs';
import * as z from 'zod';
import { kineError } from '../errors';
import type { Timers } from '../host/ports';
import { writeTextAtomic } from '../storage/atomic';
import { resolveInside } from '../storage/paths';

export const LOCK_REL = '.kine/lock';
export const HEARTBEAT_MS = 30_000;
/** A lock from another host with a heartbeat at least this old is only a question, not a block (10 §9). */
export const STALE_HEARTBEAT_MS = 10 * 60 * 1000;

export const LockInfoSchema = z.strictObject({
  appInstanceId: z.string(),
  hostname: z.string(),
  pid: z.number().int(),
  openedAt: z.number(),
  heartbeatAt: z.number(),
  appVersion: z.string(),
});
export type LockInfo = z.output<typeof LockInfoSchema>;

export interface LockEnv {
  appInstanceId: string;
  hostname: string;
  pid: number;
  appVersion: string;
  now(): number;
  isPidAlive(pid: number): boolean;
}

/** Real pid probe: signal 0 checks existence; EPERM means the process exists. */
export function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

export type LockDecision =
  | { action: 'create' }
  | { action: 'reentrant' }
  | { action: 'takeover' }
  | { action: 'block'; reason: 'same_host' | 'other_host'; hostname: string }
  | { action: 'ask'; hostname: string; heartbeatAt: number };

/** The 10 §9 table. `existing` is the parsed lock, or null when absent (or unreadable: stale). */
export function decideLock(existing: LockInfo | null, env: LockEnv): LockDecision {
  if (existing === null) return { action: 'create' };
  if (existing.appInstanceId === env.appInstanceId) return { action: 'reentrant' };
  if (existing.hostname === env.hostname) {
    return env.isPidAlive(existing.pid)
      ? { action: 'block', reason: 'same_host', hostname: existing.hostname }
      : { action: 'takeover' };
  }
  if (env.now() - existing.heartbeatAt < STALE_HEARTBEAT_MS) {
    return { action: 'block', reason: 'other_host', hostname: existing.hostname };
  }
  return { action: 'ask', hostname: existing.hostname, heartbeatAt: existing.heartbeatAt };
}

/** Reads the lock; an unreadable or malformed file counts as no lock (a crash can leave one). */
export function readLock(root: string): LockInfo | null {
  const file = resolveInside(root, LOCK_REL);
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    // EACCES/EBUSY/EIO…: we cannot tell whether another instance holds the project, so do not open it.
    throw kineError('locked', `Cannot read the project lock: ${(e as Error).message}`, { scope: 'app' });
  }
  try {
    const r = LockInfoSchema.safeParse(JSON.parse(text));
    return r.success ? r.data : null;
  } catch {
    return null; // not JSON: a crash left a corrupt lock, which counts as stale
  }
}

export interface LockHandle {
  readonly info: LockInfo;
  /** Starts the 30 s heartbeat; `onLost` fires once if another instance took the lock over. */
  startHeartbeat(timers: Timers, onLost?: () => void): void;
  /** Stops the heartbeat and deletes the lock when it is still ours. */
  release(): void;
}

const lockedErr = (env: LockEnv, message: string) =>
  kineError('locked', message, { scope: 'app', at: env.now() });

/** Takes the lock per 10 §9 or throws `locked`. `takeOver` answers the "Open anyway?" question. */
export function acquireLock(root: string, env: LockEnv, opts: { takeOver?: boolean } = {}): LockHandle {
  const existing = readLock(root);
  const decision = decideLock(existing, env);
  switch (decision.action) {
    case 'block':
      throw lockedErr(env, decision.reason === 'same_host' ? 'Open in another window' : `Open on ${decision.hostname}`);
    case 'ask':
      if (opts.takeOver !== true) {
        throw lockedErr(
          env,
          `Last opened on ${decision.hostname} at ${new Date(decision.heartbeatAt).toISOString()}. Open anyway?`,
        );
      }
      break;
    default:
      break;
  }

  let info: LockInfo = {
    appInstanceId: env.appInstanceId,
    hostname: env.hostname,
    pid: env.pid,
    openedAt: decision.action === 'reentrant' && existing !== null ? existing.openedAt : env.now(),
    heartbeatAt: env.now(),
    appVersion: env.appVersion,
  };
  writeTextAtomic(root, LOCK_REL, JSON.stringify(info));

  let timers: Timers | undefined;
  let handle: unknown;
  let onLost: (() => void) | undefined;
  const stop = (): void => {
    if (timers !== undefined && handle !== undefined) timers.clearTimeout(handle);
    handle = undefined;
    timers = undefined;
  };
  const schedule = (): void => {
    handle = timers?.setTimeout(beat, HEARTBEAT_MS);
  };
  const beat = (): void => {
    handle = undefined;
    const current = readLock(root);
    if (current !== null && current.appInstanceId !== env.appInstanceId) {
      stop();
      onLost?.();
      return;
    }
    info = { ...info, heartbeatAt: env.now() };
    try {
      writeTextAtomic(root, LOCK_REL, JSON.stringify(info));
    } catch {
      // The drive may be gone (10 §10); the next beat retries.
    }
    schedule();
  };

  return {
    get info() {
      return info;
    },
    startHeartbeat(t, lost) {
      stop();
      timers = t;
      onLost = lost;
      schedule();
    },
    release() {
      stop();
      const current = readLock(root);
      if (current === null || current.appInstanceId === env.appInstanceId) {
        rmSync(resolveInside(root, LOCK_REL), { force: true });
      }
    },
  };
}
