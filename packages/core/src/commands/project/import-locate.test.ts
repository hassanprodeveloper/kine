// project.import and project.locate through the real engine (V16-T10, DL-96).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import { createEngine, type Engine } from '../../engine';
import type { HostRpcClient } from '../../host/host-rpc';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import { openProjectDb } from '../../project/db';
import projectModule from '../../project/project.module';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;

const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-rt-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  call(type: string, payload: unknown, kind?: 'command' | 'query'): Promise<Result>;
  ok<T = unknown>(type: string, payload: unknown, kind?: 'command' | 'query'): Promise<T>;
  picks: (string | null)[];
}

async function boot(userData = 'ud'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5 }, timers, transport } as unknown as HostPorts;
  const picks: (string | null)[] = [];
  const fakeRpc = {
    call: async (method: string) => {
      if (method !== 'dialog.openDirectory') throw new Error(`unexpected ${method}`);
      return { path: picks.shift() ?? null };
    },
    handle: () => undefined,
    close: () => undefined,
  } as unknown as HostRpcClient;
  const rpcModule = defineModule({ id: 'fake-rpc', init: (c) => c.provide('hostRpc', fakeRpc) });
  const engine = await createEngine({
    paths: { userData: join(dir, userData), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, projectModule, rpcModule],
  });
  engines.push(engine);
  const call: Rig['call'] = async (type, payload, kind = 'command') => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 2500; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const ok: Rig['ok'] = async (type, payload, kind) => {
    const r = await call(type, payload, kind);
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as never;
  };
  return { call, ok, picks };
}

import * as importCmd from './import';
import * as locateCmd from './locate';

type Created = { id: string; absPath: string };
const out = (): string => {
  const d = join(dir, 'out');
  mkdirSync(d, { recursive: true });
  return d;
};

describe('project.import / project.locate (DL-96)', () => {
  it('are discovered on the app stream and export meta', () => {
    expect(discoverCommands().get('project.import')).toBe(importCmd.command);
    expect(discoverCommands().get('project.locate')).toBe(locateCmd.command);
    expect(importCmd.meta).toMatchObject({ riskClass: 'safe', spend: 'none' });
    expect(locateCmd.meta).toMatchObject({ riskClass: 'safe', spend: 'none' });
  });

  it('round trip: exportFolder then import of the copy registers and opens it with the same node count; a cancelled pick imports nothing, a registered id is refused', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Round' });
    const ex = await r.ok<{ path: string }>('project.exportFolder', { projectId: p.id, destination: out() });
    expect(await r.ok('project.import', {})).toEqual({ projectId: null });
    r.picks.push(ex.path);
    // same id is already registered: refused, no second row
    await expect(r.ok('project.import', {})).rejects.toThrow(/already in your list/);
    const list = await r.ok<{ projects: { id: string }[] }>('projects.list', {}, 'query');
    expect(list.projects).toHaveLength(1);
    // a fresh registry (another machine) registers the copy and it opens
    const r2 = await boot('ud2');
    r2.picks.push(ex.path);
    expect(await r2.ok('project.import', {})).toEqual({ projectId: p.id });
    await r2.ok('project.open', { id: p.id });
    const a = openProjectDb(ex.path, { migrationsFolder: join(migrations, 'project') });
    expect((a.sqlite.prepare("SELECT COUNT(*) AS n FROM node WHERE type = 'scene'").get() as { n: number }).n).toBe(
      (openProjectDb(p.absPath, { migrationsFolder: join(migrations, 'project') }).sqlite.prepare("SELECT COUNT(*) AS n FROM node WHERE type = 'scene'").get() as { n: number }).n,
    );
    a.close();
  });

  it('refuses a folder with no project.db', async () => {
    const r = await boot();
    mkdirSync(join(dir, 'nothing'));
    r.picks.push(join(dir, 'nothing'));
    const res = await r.call('project.import', {});
    expect(res.ok).toBe(false);
  });

  it('locate links a moved film and refuses a different one', async () => {
    const r = await boot();
    const a = await r.ok<Created>('project.create', { name: 'A' });
    const b = await r.ok<Created>('project.create', { name: 'B' });
    const ex = await r.ok<{ path: string }>('project.exportFolder', { projectId: a.id, destination: out() });
    r.picks.push(ex.path);
    expect((await r.call('project.locate', { projectId: b.id })).ok).toBe(false);
    r.picks.push(ex.path);
    expect(await r.ok('project.locate', { projectId: a.id })).toEqual({ ok: true });
    expect(await r.ok('project.locate', { projectId: a.id })).toEqual({ ok: false }); // cancelled pick
    const list = await r.ok<{ projects: { id: string; absPath: string; missing: boolean }[] }>('projects.list', {}, 'query');
    expect(list.projects.find((x) => x.id === a.id)).toMatchObject({ absPath: ex.path, missing: false });
  });
});
