// project.rename / project.trash through the real engine, with a fake host RPC (Task 1.18).
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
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
import { LOCK_REL } from '../../project/lock';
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

interface TrashRig {
  call(type: string, payload: unknown, kind?: 'command' | 'query'): Promise<Result>;
  ok<T = unknown>(type: string, payload: unknown, kind?: 'command' | 'query'): Promise<T>;
  trashed: string[];
  failTrash: { on: boolean };
}

async function boot(): Promise<TrashRig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5 }, timers, transport } as unknown as HostPorts;
  const trashed: string[] = [];
  const failTrash = { on: false };
  const fakeRpc = {
    call: async (method: string, params: { absPath: string }) => {
      if (method !== 'shell.trashItem') throw new Error(`unexpected ${method}`);
      if (failTrash.on) throw new Error('trash failed');
      trashed.push(params.absPath);
      rmSync(params.absPath, { recursive: true, force: true }); // the OS moved it out of the root
      return null;
    },
    handle: () => undefined,
    close: () => undefined,
  } as unknown as HostRpcClient;
  const rpcModule = defineModule({ id: 'fake-rpc', init: (c) => c.provide('hostRpc', fakeRpc) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, projectModule, rpcModule],
  });
  engines.push(engine);
  const call: TrashRig['call'] = async (type, payload, kind = 'command') => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream: 'app', type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 50; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const ok: TrashRig['ok'] = async (type, payload, kind) => {
    const r = await call(type, payload, kind);
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as never;
  };
  return { call, ok, trashed, failTrash };
}

type Created = { id: string; absPath: string };
type Listed = { projects: { id: string; name: string; absPath: string }[] };
const dbName = (absPath: string): string => {
  const db = openProjectDb(absPath, { migrationsFolder: join(migrations, 'project') });
  try {
    return (db.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name;
  } finally {
    db.close();
  }
};

function writeLock(absPath: string, over: Record<string, unknown>): void {
  mkdirSync(join(absPath, '.kine'), { recursive: true });
  writeFileSync(
    join(absPath, LOCK_REL),
    JSON.stringify({ appInstanceId: 'other', hostname: hostname(), pid: process.pid, openedAt: 1, heartbeatAt: Date.now(), appVersion: 't', ...over }),
  );
}

describe('registration', () => {
  it('registers project.rename and project.trash on the app stream', () => {
    for (const t of ['project.rename', 'project.trash']) expect(discoverCommands().get(t)?.stream, t).toBe('app');
  });
});

describe('project.rename', () => {
  it('changes the name only: folder and slug stay, registry and project.db agree', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'First Name' });
    expect(await r.ok('project.rename', { id: p.id, name: '  Second Name ' })).toEqual({ id: p.id, name: 'Second Name' });
    const list = await r.ok<Listed>('projects.list', {}, 'query');
    expect(list.projects).toEqual([expect.objectContaining({ id: p.id, name: 'Second Name', absPath: p.absPath })]);
    expect(existsSync(p.absPath)).toBe(true);
    expect(dbName(p.absPath)).toBe('Second Name');
  });

  it('renames an open project through its own transaction', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Open One' });
    await r.ok('project.open', { id: p.id });
    await r.ok('project.rename', { id: p.id, name: 'Renamed Open' });
    const list = await r.ok<Listed>('projects.list', {}, 'query');
    expect(list.projects[0]).toMatchObject({ name: 'Renamed Open', absPath: p.absPath });
    await r.ok('project.close', { id: p.id });
    expect(dbName(p.absPath)).toBe('Renamed Open');
  });

  it('rename while another process holds the lock updates the registry; a later open writes it into project.db', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Locked Old' });
    writeLock(p.absPath, {}); // live: our own pid under another instance id
    await r.ok('project.rename', { id: p.id, name: 'Locked New' });
    expect((await r.ok<Listed>('projects.list', {}, 'query')).projects[0]!.name).toBe('Locked New');
    expect(dbName(p.absPath)).toBe('Locked Old');
    rmSync(join(p.absPath, LOCK_REL));
    await r.ok('project.open', { id: p.id });
    await r.ok('project.close', { id: p.id });
    expect(dbName(p.absPath)).toBe('Locked New');
    expect((await r.ok<Listed>('projects.list', {}, 'query')).projects[0]!.name).toBe('Locked New');
  });

  it('rejects an empty name and an unknown id', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Keep' });
    expect(await r.call('project.rename', { id: p.id, name: '   ' })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(await r.call('project.rename', { id: ulid(), name: 'X' })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});

describe('project.trash', () => {
  it('calls shell.trashItem with the absolute folder and removes the registry row', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Doomed' });
    expect(await r.ok('project.trash', { id: p.id })).toEqual({ id: p.id });
    expect(r.trashed).toEqual([p.absPath]);
    expect(existsSync(p.absPath)).toBe(false);
    expect((await r.ok<Listed>('projects.list', {}, 'query')).projects).toEqual([]);
  });

  it('refuses an open project with a locked error and trashes nothing', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Busy' });
    await r.ok('project.open', { id: p.id });
    expect(await r.call('project.trash', { id: p.id })).toMatchObject({ ok: false, error: { code: 'locked' } });
    expect(r.trashed).toEqual([]);
    expect(existsSync(p.absPath)).toBe(true);
    expect((await r.ok<Listed>('projects.list', {}, 'query')).projects).toHaveLength(1);
  });

  it('refuses a project another live process holds, but trashes past a stale lock', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Held' });
    writeLock(p.absPath, {}); // same host, live pid
    expect(await r.call('project.trash', { id: p.id })).toMatchObject({ ok: false, error: { code: 'locked' } });
    expect(r.trashed).toEqual([]);
    writeLock(p.absPath, { hostname: 'elsewhere', heartbeatAt: Date.now() }); // other host, fresh
    expect(await r.call('project.trash', { id: p.id })).toMatchObject({ ok: false, error: { code: 'locked' } });
    writeLock(p.absPath, { pid: 2 ** 22 - 1 }); // same host, dead pid -> stale
    expect(await r.ok('project.trash', { id: p.id })).toEqual({ id: p.id });
    expect(r.trashed).toEqual([p.absPath]);
  });

  it('keeps the registry row when the OS trash fails', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Stuck' });
    r.failTrash.on = true;
    expect((await r.call('project.trash', { id: p.id })).ok).toBe(false);
    expect((await r.ok<Listed>('projects.list', {}, 'query')).projects).toHaveLength(1);
  });

  it('a project whose folder is already gone is just removed from the registry', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Gone' });
    rmSync(p.absPath, { recursive: true });
    await r.ok('project.trash', { id: p.id });
    expect(r.trashed).toEqual([]);
    expect((await r.ok<Listed>('projects.list', {}, 'query')).projects).toEqual([]);
  });

  it('rejects an unknown id', async () => {
    const r = await boot();
    expect(await r.call('project.trash', { id: ulid() })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});
