import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { KineErrorException } from '../errors';
import type { Timers } from '../host/ports';
import {
  acquireLock,
  decideLock,
  HEARTBEAT_MS,
  LOCK_REL,
  readLock,
  STALE_HEARTBEAT_MS,
  type LockEnv,
  type LockInfo,
} from './lock';

let root: string;
let clock: number;
let alive: Set<number>;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kine-lock-'));
  clock = 1_000_000;
  alive = new Set([100]);
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const env = (over: Partial<LockEnv> = {}): LockEnv => ({
  appInstanceId: 'me',
  hostname: 'host-a',
  pid: 100,
  appVersion: '1.2.3',
  now: () => clock,
  isPidAlive: (pid) => alive.has(pid),
  ...over,
});
const info = (over: Partial<LockInfo> = {}): LockInfo => ({
  appInstanceId: 'other',
  hostname: 'host-a',
  pid: 200,
  openedAt: clock - 5000,
  heartbeatAt: clock - 1000,
  appVersion: '1.2.3',
  ...over,
});
const writeLock = (l: unknown): void => {
  mkdirSync(join(root, '.kine'), { recursive: true });
  writeFileSync(join(root, LOCK_REL), typeof l === 'string' ? l : JSON.stringify(l));
};
const onDisk = (): LockInfo => JSON.parse(readFileSync(join(root, LOCK_REL), 'utf8')) as LockInfo;
const lockedError = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe('locked');
    return (e as KineErrorException).kine.message;
  }
  throw new Error('expected a locked error');
};

describe('decideLock (10 §9 table)', () => {
  it('no lock -> create', () => expect(decideLock(null, env())).toEqual({ action: 'create' }));
  it('lock by this app instance -> re-entrant', () => {
    expect(decideLock(info({ appInstanceId: 'me' }), env())).toEqual({ action: 'reentrant' });
  });
  it('same host, pid not alive -> stale, take over silently', () => {
    expect(decideLock(info({ pid: 200 }), env()).action).toBe('takeover');
  });
  it('same host, pid alive -> block', () => {
    alive.add(200);
    expect(decideLock(info({ pid: 200 }), env())).toMatchObject({ action: 'block', reason: 'same_host' });
  });
  it('other host, heartbeat < 10 min -> block', () => {
    const l = info({ hostname: 'host-b', heartbeatAt: clock - (STALE_HEARTBEAT_MS - 1) });
    expect(decideLock(l, env())).toMatchObject({ action: 'block', reason: 'other_host', hostname: 'host-b' });
  });
  it('other host, heartbeat >= 10 min -> ask', () => {
    const l = info({ hostname: 'host-b', heartbeatAt: clock - STALE_HEARTBEAT_MS });
    expect(decideLock(l, env())).toMatchObject({ action: 'ask', hostname: 'host-b' });
  });
});

describe('acquireLock', () => {
  it('creates the lock file with the 10 §9 fields', () => {
    const h = acquireLock(root, env());
    expect(onDisk()).toEqual({ appInstanceId: 'me', hostname: 'host-a', pid: 100, openedAt: clock, heartbeatAt: clock, appVersion: '1.2.3' });
    h.release();
    expect(existsSync(join(root, LOCK_REL))).toBe(false);
  });

  it('a second instance on the same host is blocked while the first pid lives', () => {
    alive.add(300);
    acquireLock(root, env());
    const msg = lockedError(() => acquireLock(root, env({ appInstanceId: 'second', pid: 300 })));
    expect(msg).toMatch(/another window/i);
    expect(onDisk().appInstanceId).toBe('me');
  });

  it('re-entrant: the same instance keeps openedAt', () => {
    acquireLock(root, env());
    clock += 60_000;
    acquireLock(root, env());
    expect(onDisk()).toMatchObject({ appInstanceId: 'me', openedAt: 1_000_000, heartbeatAt: clock });
  });

  it('takes over a stale lock of a dead pid', () => {
    writeLock(info({ pid: 999 }));
    acquireLock(root, env());
    expect(onDisk().appInstanceId).toBe('me');
  });

  it('blocks on a recent lock from another host with its name', () => {
    writeLock(info({ hostname: 'studio-mac', heartbeatAt: clock - 1000 }));
    expect(lockedError(() => acquireLock(root, env()))).toBe('Open on studio-mac');
  });

  it('asks about an old lock from another host, and takeOver confirms it', () => {
    writeLock(info({ hostname: 'studio-mac', heartbeatAt: clock - STALE_HEARTBEAT_MS - 1 }));
    expect(lockedError(() => acquireLock(root, env()))).toMatch(/^Last opened on studio-mac at .+\. Open anyway\?$/);
    acquireLock(root, env(), { takeOver: true });
    expect(onDisk().appInstanceId).toBe('me');
  });

  it('takeOver does not override a live same-host process or a recent other host', () => {
    alive.add(200);
    writeLock(info());
    lockedError(() => acquireLock(root, env(), { takeOver: true }));
    writeLock(info({ hostname: 'host-b' }));
    lockedError(() => acquireLock(root, env(), { takeOver: true }));
  });

  it('treats a corrupt lock file as stale', () => {
    writeLock('{not json');
    acquireLock(root, env());
    expect(onDisk().pid).toBe(100);
    writeLock('{"hostname":1}');
    acquireLock(root, env());
    expect(onDisk().pid).toBe(100);
  });

  it('does not treat IO errors as "no lock": ENOENT is null, anything else is a locked error', () => {
    // a directory where the lock file should be -> EISDIR on read
    mkdirSync(join(root, '.kine', 'lock'), { recursive: true });
    expect(lockedError(() => acquireLock(root, env()))).toMatch(/Cannot read the project lock/);
    expect(() => readLock(root)).toThrow(/Cannot read the project lock/);
  });

  it('missing lock file reads as null', () => {
    expect(readLock(root)).toBeNull();
  });

  it('release leaves a lock that another instance has taken', () => {
    const h = acquireLock(root, env());
    writeLock(info({ appInstanceId: 'thief' }));
    h.release();
    expect(onDisk().appInstanceId).toBe('thief');
  });
});

describe('heartbeat', () => {
  const fakeTimers = () => {
    const pending: { cb: () => void; ms: number }[] = [];
    const timers: Timers = {
      setTimeout: (cb, ms) => {
        const t = { cb, ms };
        pending.push(t);
        return t;
      },
      clearTimeout: (h) => {
        const i = pending.indexOf(h as (typeof pending)[number]);
        if (i >= 0) pending.splice(i, 1);
      },
    };
    return { timers, pending };
  };

  it('rewrites heartbeatAt every 30 s and stops on release', () => {
    const { timers, pending } = fakeTimers();
    const h = acquireLock(root, env());
    h.startHeartbeat(timers);
    expect(pending).toHaveLength(1);
    expect(pending[0]!.ms).toBe(HEARTBEAT_MS);
    expect(HEARTBEAT_MS).toBe(30_000);
    clock += HEARTBEAT_MS;
    pending.shift()!.cb();
    expect(onDisk().heartbeatAt).toBe(clock);
    expect(onDisk().openedAt).toBe(1_000_000);
    expect(pending).toHaveLength(1);
    h.release();
    expect(pending).toHaveLength(0);
  });

  it('stops and reports when the lock was taken by someone else', () => {
    const { timers, pending } = fakeTimers();
    let lost = 0;
    const h = acquireLock(root, env());
    h.startHeartbeat(timers, () => lost++);
    writeLock(info({ appInstanceId: 'thief' }));
    pending.shift()!.cb();
    expect(lost).toBe(1);
    expect(pending).toHaveLength(0);
    expect(onDisk().appInstanceId).toBe('thief');
  });
});
