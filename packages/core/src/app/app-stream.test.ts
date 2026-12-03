import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import * as z from 'zod';
import { afterEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { defineCommand } from '../commands/define';
import { createEngine, type Engine } from '../engine';
import { kineError } from '../errors';
import type { HostPorts, Transport } from '../host/ports';
import { query as snapshotQuery } from '../queries/app-snapshot';
import appDbModule from './app-db.module';
import appStreamModule from './app-stream.module';
import { credentials } from './schema';

type Msg = Envelope;
const dirs: string[] = [];
const engines: Engine[] = [];
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

async function boot(dir = mkdtempSync(join(tmpdir(), 'kine-appstream-')), appVersion?: string) {
  if (!dirs.includes(dir)) dirs.push(dir);
  const listeners = new Set<(m: unknown) => void>();
  const sent: Msg[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Msg),
    onReset: () => () => {},
  };
  const host = {
    process: { spawn: () => Promise.reject(new Error('no')) },
    clock: { now: () => 5000 },
    timers: { setTimeout: (cb: () => void, ms: number) => setTimeout(cb, ms), clearTimeout: (h: unknown) => clearTimeout(h as never) },
    transport,
  } as unknown as HostPorts;
  const calls = { n: 0, failN: 0 };
  const act = defineCommand({
    type: 'test.act',
    payload: z.object({}),
    result: z.object({ n: z.number() }),
    stream: 'app',
    handle: async (ctx) => {
      const n = ++calls.n;
      await new Promise((r) => setTimeout(r, 5));
      const log = ctx.engine.get('appEvents');
      log.transaction(
        (fn) => ctx.engine.get('appDb').sqlite.transaction(fn)(),
        () => log.emit([{ type: 'provider.status', entityId: 'p', data: { provider: 'p', state: 'ok' } }], {
          commandId: ctx.commandId!,
          clientId: ctx.client.id,
        }),
      );
      return { n };
    },
  });
  const fail = defineCommand({
    type: 'test.fail',
    payload: z.object({}),
    result: z.object({}),
    stream: 'app',
    handle: () => {
      calls.failN++;
      throw kineError('invalid_request', 'nope');
    },
  });
  const engine = await createEngine({
    paths: { userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../migrations') },
    host,
    boot: { devFlags: [], testMode: true, ...(appVersion !== undefined ? { appVersion } : {}) },
    modules: [appDbModule, appStreamModule],
    defs: { commands: [act, fail], queries: [snapshotQuery] },
  });
  engines.push(engine);
  const send = (m: unknown) => listeners.forEach((cb) => cb(m));
  const cmd = (type: string, id = ulid()) => ({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type, payload: {}, sentAt: 1 });
  const results = (id: string) => sent.filter((m) => m.kind === 'result' && m.id === id);
  const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
  return { dir, engine, send, sent, cmd, results, tick, calls };
}

const frames = (sent: Msg[]) => sent.filter((m): m is Extract<Msg, { kind: 'frame' }> => m.kind === 'frame');

describe('app stream: command replay', () => {
  it('replays a repeated commandId: same result, handler once, one event', async () => {
    const t = await boot();
    const c = t.cmd('test.act');
    t.send(c);
    await t.tick();
    t.send(c);
    await t.tick();
    const r = t.results(c.id);
    expect(r).toHaveLength(2);
    expect(r[1]).toEqual(r[0]);
    expect(t.calls.n).toBe(1);
    expect((await snap(t)).lastSeq).toBe(1);
  });

  it('runs concurrent duplicates once', async () => {
    const t = await boot();
    const c = t.cmd('test.act');
    t.send(c);
    t.send(c);
    await t.tick();
    const r = t.results(c.id);
    expect(r).toHaveLength(2);
    expect(r[1]).toEqual(r[0]);
    expect(t.calls.n).toBe(1);
  });

  it('replays a failed result too', async () => {
    const t = await boot();
    const c = t.cmd('test.fail');
    t.send(c);
    await t.tick();
    t.send(c);
    await t.tick();
    const r = t.results(c.id);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(r[1]).toEqual(r[0]);
    expect(t.calls.failN).toBe(1);
  });

  it('replays after an engine restart on the same app.db', async () => {
    const a = await boot();
    const c = a.cmd('test.act');
    a.send(c);
    await a.tick();
    await a.engine.stop();
    engines.length = 0;
    const b = await boot(a.dir);
    b.send(c);
    await b.tick();
    expect(b.calls.n).toBe(0);
    expect(b.results(c.id)[0]).toMatchObject({ ok: true, data: { n: 1 } });
  });
});

describe('app stream: subscribe', () => {
  const sub = (afterSeq: number | null) => ({ kind: 'subscribe', id: ulid(), stream: 'app', afterSeq });

  it('afterSeq=null delivers live frames; the caller flushes immediately', async () => {
    const t = await boot();
    t.send(sub(null));
    await t.tick(5);
    const c = t.cmd('test.act');
    t.send(c);
    await t.tick(20);
    const f = frames(t.sent);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ stream: 'app', fromSeq: 1, toSeq: 1 });
    expect(f[0]!.events[0]).toMatchObject({ type: 'provider.status', causedBy: c.id });
  });

  it('reconnect replays events after the cursor', async () => {
    const t = await boot();
    t.send(t.cmd('test.act'));
    t.send(t.cmd('test.act'));
    await t.tick();
    t.send(sub(1));
    await t.tick(10);
    const f = frames(t.sent);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ fromSeq: 2, toSeq: 2 });
  });

  it('an afterSeq ahead of the store resets with compacted', async () => {
    const t = await boot();
    t.send(sub(99));
    await t.tick(10);
    expect(t.sent.find((m) => m.kind === 'stream.reset')).toMatchObject({ stream: 'app', reason: 'compacted' });
  });
});

async function snap(t: Awaited<ReturnType<typeof boot>>) {
  const id = ulid();
  t.send({ kind: 'query', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type: 'app.snapshot', payload: {}, sentAt: 1 });
  await t.tick(20);
  const r = t.results(id)[0] as { ok: true; data: unknown };
  expect(r.ok).toBe(true);
  return r.data as { lastSeq: number; providers: { last4: string | null }[]; settings: { 'dev.flags': Record<string, boolean> } };
}

describe('app.snapshot', () => {
  it('returns appVersion from boot when set (V15-T01)', async () => {
    const t = await boot(undefined, '1.2.3');
    expect(((await snap(t)) as { appVersion?: string }).appVersion).toBe('1.2.3');
    const u = await boot();
    expect(((await snap(u)) as { appVersion?: string }).appVersion).toBeUndefined();
  });

  it('lists provider metadata only, maps empty last4 to null, returns empty dev flags', async () => {
    const t = await boot();
    const { openAppDb } = await import('./db');
    await t.engine.stop();
    engines.length = 0;
    const raw = openAppDb({ userData: t.dir, projectsRoot: t.dir, resources: t.dir, temp: t.dir, migrations: resolve(__dirname, '../../../../migrations') });
    raw.orm.insert(credentials).values([
      { provider: 'seedance', kind: 'api_key', ciphertext: Buffer.from('SECRETBYTES'), last4: 'abcd', status: 'valid', testedAt: 7 },
      { provider: 'short', kind: 'api_key', ciphertext: Buffer.from('SECRETBYTES'), last4: '', status: 'untested' },
    ]).run();
    raw.close();
    const t2 = await boot(t.dir);
    const id = ulid();
    t2.send({ kind: 'query', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type: 'app.snapshot', payload: {}, sentAt: 1 });
    await t2.tick(20);
    const r = t2.results(id)[0] as { ok: true; data: unknown };
    expect(JSON.stringify(r)).not.toMatch(/ciphertext|SECRETBYTES/);
    const d = r.data as Awaited<ReturnType<typeof snap>> & { providers: Record<string, unknown>[]; llm: unknown; connectivity: unknown };
    expect(d.providers).toEqual(
      expect.arrayContaining([
        { provider: 'seedance', kind: 'api_key', last4: 'abcd', status: 'valid', testedAt: 7 },
        { provider: 'short', kind: 'api_key', last4: null, status: 'untested', testedAt: null },
      ]),
    );
    expect(d.settings['dev.flags']).toEqual({});
    expect(d.llm).toBeNull();
    expect(d.connectivity).toBeNull();
  });
});
