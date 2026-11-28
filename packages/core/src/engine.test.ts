import { ulid } from 'ulid';
import * as z from 'zod';
import { describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { kineError } from './errors';
import { defineCommand } from './commands/define';
import { createEngine } from './engine';
import type { HostPorts, Transport } from './host/ports';
import { defineModule, type EngineModule } from './modules';
import { defineQuery } from './queries/define';
import type { StreamJournal, StreamSink } from './streams';

function memoryTransport(): {
  transport: Transport;
  sent: Envelope[];
  send(m: unknown): void;
  reset(): void;
} {
  const listeners = new Set<(m: unknown) => void>();
  const resets = new Set<() => void>();
  const sent: Envelope[] = [];
  return {
    sent,
    transport: {
      onMessage: (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      post: (m) => sent.push(m as Envelope),
      onReset: (cb) => {
        resets.add(cb);
        return () => resets.delete(cb);
      },
    },
    send: (m) => listeners.forEach((cb) => cb(m)),
    reset: () => resets.forEach((cb) => cb()),
  };
}

const paths = { userData: '/u', projectsRoot: '/p', resources: '/r', temp: '/t', migrations: '/m' };

async function boot(opts: { modules?: EngineModule[]; commands?: unknown[]; queries?: unknown[] } = {}) {
  const t = memoryTransport();
  const host = {
    process: { spawn: () => Promise.reject(new Error('no')) },
    clock: { now: () => 1234 },
    timers: { setTimeout: () => 0, clearTimeout: () => undefined },
    transport: t.transport,
  } as unknown as HostPorts;
  const engine = await createEngine({
    paths,
    host,
    boot: { devFlags: [], testMode: true },
    modules: opts.modules ?? [],
    ...(opts.commands || opts.queries
      ? { defs: { commands: (opts.commands ?? []) as never[], queries: (opts.queries ?? []) as never[] } }
      : {}),
  });
  const results = (): Extract<Envelope, { kind: 'result' }>[] =>
    t.sent.filter((m): m is Extract<Envelope, { kind: 'result' }> => m.kind === 'result');
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
  return { engine, ...t, results, tick };
}

const queryEnv = (type: string, payload: unknown, id = ulid()) => ({
  kind: 'query' as const,
  id,
  clientId: LOCAL_DESKTOP_CLIENT_ID,
  stream: 'app' as const,
  type,
  payload,
});

describe('createEngine', () => {
  it('answers app.ping with { pong: true, at }', async () => {
    const e = await boot();
    const q = queryEnv('app.ping', {});
    e.send(q);
    await e.tick();
    expect(e.results()).toHaveLength(1);
    expect(e.results()[0]).toMatchObject({ id: q.id, ok: true, data: { pong: true, at: 1234 } });
  });

  it('rejects an invalid payload with invalid_request', async () => {
    const e = await boot();
    const q = queryEnv('app.ping', { nope: 1 });
    e.send(q);
    await e.tick();
    expect(e.results()[0]).toMatchObject({ id: q.id, ok: false, error: { code: 'invalid_request' } });
  });

  it('rejects an unknown query/command type with invalid_request', async () => {
    const e = await boot();
    const q = queryEnv('does.not.exist', {});
    const c = { ...queryEnv('does.not.exist', {}), kind: 'command', sentAt: 1 };
    e.send(q);
    e.send(c);
    await e.tick();
    expect(e.results().map((r) => (r.ok ? 'ok' : r.error.code))).toEqual(['invalid_request', 'invalid_request']);
  });

  it('rejects an invalid envelope (bad kind) with invalid_request when an id is present', async () => {
    const e = await boot();
    const id = ulid();
    e.send({ kind: 'bogus', id });
    e.send({ kind: 'query', id: 'not-a-ulid' });
    e.send('garbage');
    await e.tick();
    expect(e.results()).toHaveLength(1);
    expect(e.results()[0]).toMatchObject({ id, ok: false, error: { code: 'invalid_request' } });
  });

  it('rejects a message over 4 MB', async () => {
    const e = await boot();
    const q = queryEnv('app.ping', { blob: 'x'.repeat(4 * 1024 * 1024 + 1) });
    e.send(q);
    await e.tick();
    expect(e.results()[0]).toMatchObject({
      id: q.id,
      ok: false,
      error: { code: 'invalid_request', message: expect.stringContaining('4 MB') },
    });
  });

  it('survives a 200k-element array without crashing', async () => {
    const e = await boot();
    const q = queryEnv('app.ping', { a: new Array(200_000).fill(1) });
    e.send(q);
    await e.tick();
    expect(e.results()[0]).toMatchObject({ id: q.id, ok: false, error: { code: 'invalid_request' } });
    const p = queryEnv('app.ping', {});
    e.send(p);
    await e.tick();
    expect(e.results().at(-1)).toMatchObject({ id: p.id, ok: true });
  });

  it('answers internal when a journal throws on subscribe, and keeps working', async () => {
    const e = await boot({
      modules: [
        defineModule({
          id: 'app-stream',
          init: (ctx) =>
            ctx.get('streams').register('app', () => ({
              subscribe: () => {
                throw new Error('boom');
              },
            })),
        }),
      ],
    });
    const sub = { kind: 'subscribe', id: ulid(), stream: 'app', afterSeq: null };
    e.send(sub);
    await e.tick();
    expect(e.results()[0]).toMatchObject({ id: sub.id, ok: false, error: { code: 'internal' } });
    const q = queryEnv('app.ping', {});
    e.send(q);
    await e.tick();
    expect(e.results().at(-1)).toMatchObject({ id: q.id, ok: true });
  });

  it('does not answer client-sent result/frame envelopes', async () => {
    const e = await boot();
    e.send({ kind: 'result', id: ulid(), ok: true, data: 1 });
    e.send({ kind: 'frame', stream: 'app', fromSeq: 1, toSeq: 1, events: [] });
    e.send({ kind: 'stream.reset', stream: 'app', reason: 'compacted' });
    await e.tick();
    expect(e.sent).toHaveLength(0);
  });

  it('accepts a payload just under 4 MB', async () => {
    const echo = defineQuery({
      type: 'test.echo',
      payload: z.object({ s: z.string() }),
      result: z.object({ n: z.number() }),
      stream: 'app',
      handle: (_c, p) => ({ n: p.s.length }),
    });
    const e = await boot({ queries: [echo] });
    const q = queryEnv('test.echo', { s: 'x'.repeat(4 * 1024 * 1024 - 1024) });
    e.send(q);
    await e.tick();
    expect(e.results()[0]).toMatchObject({ ok: true, data: { n: 4 * 1024 * 1024 - 1024 } });
  });

  it('validates handler results and maps thrown errors', async () => {
    const bad = defineQuery({
      type: 'test.bad',
      payload: z.object({}),
      result: z.object({ n: z.number() }),
      stream: 'app',
      handle: () => ({ n: 'x' }) as never,
    });
    const thrower = defineCommand({
      type: 'test.throw',
      payload: z.object({}),
      result: z.object({}),
      stream: 'app',
      handle: () => {
        throw { code: 'locked', message: 'nope', retryable: false };
      },
    });
    const crash = defineCommand({
      type: 'test.crash',
      payload: z.object({}),
      result: z.object({}),
      stream: 'app',
      handle: () => {
        throw new Error('secret detail');
      },
    });
    const e = await boot({ queries: [bad], commands: [thrower, crash] });
    const a = queryEnv('test.bad', {});
    const b = { ...queryEnv('test.throw', {}), kind: 'command', sentAt: 1 };
    const c = { ...queryEnv('test.crash', {}), kind: 'command', sentAt: 1 };
    e.send(a);
    e.send(b);
    e.send(c);
    await e.tick();
    const byId = (id: string) => e.results().find((r) => r.id === id);
    const [r1, r2, r3] = [byId(a.id), byId(b.id), byId(c.id)];
    expect(r1).toMatchObject({ ok: false, error: { code: 'internal' } });
    expect(r2).toMatchObject({ ok: false, error: { code: 'locked', message: 'nope' } });
    expect(r3).toMatchObject({ ok: false, error: { code: 'internal' } });
    expect(JSON.stringify(r3)).not.toContain('secret detail');
  });

  it('maps a thrown KineErrorException to its code and hides details of unknown throws', async () => {
    const locked = defineCommand({
      type: 'test.locked',
      payload: z.object({}),
      result: z.object({}),
      stream: 'app',
      handle: () => {
        throw kineError('locked', 'x', { retryable: true });
      },
    });
    const leak = defineQuery({
      type: 'test.leak',
      payload: z.object({}),
      result: z.object({}),
      stream: 'app',
      handle: () => {
        throw new TypeError('db password=hunter2');
      },
    });
    const e = await boot({ commands: [locked], queries: [leak] });
    const a = { ...queryEnv('test.locked', {}), kind: 'command', sentAt: 1 };
    const b = queryEnv('test.leak', {});
    e.send(a);
    e.send(b);
    await e.tick();
    const byId = (id: string) => e.results().find((r) => r.id === id);
    expect(byId(a.id)).toMatchObject({ ok: false, error: { code: 'locked', message: 'x', retryable: true } });
    const leaked = byId(b.id);
    expect(leaked).toMatchObject({ ok: false, error: { code: 'internal', message: 'internal error' } });
    expect(JSON.stringify(leaked)).not.toMatch(/hunter2|TypeError|at .*\.ts/);
  });

  it('gives handlers client, commandId, now and the project id', async () => {
    let seen: unknown;
    const spy = defineCommand({
      type: 'test.spy',
      payload: z.object({}),
      result: z.object({}),
      stream: 'project',
      handle: (ctx) => {
        seen = { client: ctx.client, commandId: ctx.commandId, now: ctx.now, projectId: ctx.projectId };
        return {};
      },
    });
    const e = await boot({ commands: [spy] });
    const pid = ulid();
    const id = ulid();
    e.send({ kind: 'command', id, clientId: 'local-desktop', stream: `project:${pid}`, type: 'test.spy', payload: {}, sentAt: 1 });
    await e.tick();
    expect(seen).toEqual({ client: { id: 'local-desktop', permissions: ['*'] }, commandId: id, now: 1234, projectId: pid });
    // wrong stream kind for the definition
    e.send({ kind: 'command', id: ulid(), clientId: 'local-desktop', stream: 'app', type: 'test.spy', payload: {}, sentAt: 1 });
    await e.tick();
    expect(e.results().at(-1)).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });

  it('starts modules in dependsOn order and stops them in reverse', async () => {
    const log: string[] = [];
    const mk = (id: string, dependsOn?: string[]): EngineModule =>
      defineModule({
        id,
        ...(dependsOn ? { dependsOn } : {}),
        init: () => void log.push(`init:${id}`),
        start: () => void log.push(`start:${id}`),
        stop: () => void log.push(`stop:${id}`),
      });
    const e = await boot({ modules: [mk('c', ['b']), mk('a'), mk('b', ['a'])] });
    expect(log).toEqual(['init:a', 'init:b', 'init:c', 'start:a', 'start:b', 'start:c']);
    log.length = 0;
    await e.engine.stop();
    expect(log).toEqual(['stop:c', 'stop:b', 'stop:a']);
  });

  it('fails on a missing dependency or a cycle', async () => {
    const m = (id: string, dependsOn: string[]): EngineModule => defineModule({ id, dependsOn, init: () => undefined });
    await expect(boot({ modules: [m('a', ['zzz'])] })).rejects.toThrow(/zzz/);
    await expect(boot({ modules: [m('a', ['b']), m('b', ['a'])] })).rejects.toThrow(/cycle/);
  });

  it('modules share services through the context', async () => {
    let got: unknown;
    const e = await boot({
      modules: [
        defineModule({
          id: 'x',
          init: (ctx) => {
            got = ctx.get('streams');
            expect(ctx.paths).toEqual(paths);
            expect(ctx.has('streams')).toBe(true);
          },
        }),
      ],
    });
    expect(got).toBeDefined();
    await e.engine.stop();
  });

  it('subscribe goes through the stream registry; unknown stream is invalid_request; reset drops subscriptions', async () => {
    let sink: StreamSink | undefined;
    let unsubscribed = 0;
    let afterSeqSeen: number | null | undefined;
    const journal: StreamJournal = {
      subscribe: (afterSeq, s) => {
        afterSeqSeen = afterSeq;
        sink = s;
        return () => void unsubscribed++;
      },
    };
    const e = await boot({
      modules: [
        defineModule({
          id: 'app-stream',
          init: (ctx) => ctx.get('streams').register('app', () => journal),
        }),
      ],
    });
    const sub = { kind: 'subscribe', id: ulid(), stream: 'app', afterSeq: 7 };
    e.send(sub);
    await e.tick();
    expect(afterSeqSeen).toBe(7);
    expect(sink!.clientId).toBe(LOCAL_DESKTOP_CLIENT_ID);
    expect(e.results().at(-1)).toMatchObject({ id: sub.id, ok: true });
    sink!.frame({ stream: 'app', fromSeq: 8, toSeq: 8, events: [] });
    expect(e.sent.at(-1)).toMatchObject({ kind: 'frame', stream: 'app', toSeq: 8 });

    const pid = ulid();
    e.send({ kind: 'subscribe', id: ulid(), stream: `project:${pid}`, afterSeq: null });
    await e.tick();
    expect(e.results().at(-1)).toMatchObject({ ok: false, error: { code: 'invalid_request' } });

    e.send({ kind: 'unsubscribe', id: ulid(), stream: 'app' });
    await e.tick();
    expect(unsubscribed).toBe(1);

    e.send({ ...sub, id: ulid() });
    await e.tick();
    e.reset();
    expect(unsubscribed).toBe(2);
  });

  it('stop removes the transport listener', async () => {
    const e = await boot();
    await e.engine.stop();
    e.send(queryEnv('app.ping', {}));
    await e.tick();
    expect(e.results()).toHaveLength(0);
  });
});

describe('module discovery', () => {
  it('discovers *.module.ts exported by name and as default exactly once (app-db boots)', async () => {
    const { discoverModules } = await import('./engine');
    const ids = discoverModules().map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain('app-db');
  });
});
