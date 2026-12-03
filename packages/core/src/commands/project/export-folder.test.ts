// project.exportFolder through the real engine (V16-T05, DL-101 (4)).
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
import { LOCK_REL } from '../../project/lock';
import { command, meta } from './export-folder';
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
    for (let i = 0; i < 2500; i++) {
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
const dest = (): string => {
  const d = join(dir, 'out');
  mkdirSync(d, { recursive: true });
  return d;
};

describe('project.exportFolder', () => {
  it('is discovered on the app stream and exports meta', () => {
    expect(discoverCommands().get('project.exportFolder')).toBe(command);
    expect(meta).toMatchObject({ riskClass: 'safe', spend: 'none' });
  });

  it('copies project.db and media, never tmp/ or the lock file; a closed film is read from disk', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'My Film' });
    mkdirSync(join(p.absPath, 'media'), { recursive: true });
    writeFileSync(join(p.absPath, 'media', 'a.mp4'), 'clip');
    mkdirSync(join(p.absPath, 'tmp'), { recursive: true });
    writeFileSync(join(p.absPath, 'tmp', 'scratch.bin'), 'x');
    mkdirSync(join(p.absPath, '.kine'), { recursive: true });
    writeFileSync(join(p.absPath, LOCK_REL), '{}');
    const out = await r.ok<{ path: string }>('project.exportFolder', { projectId: p.id, destination: dest() });
    expect(out.path.startsWith(join(dir, 'out', 'my-film_film_'))).toBe(true);
    expect(existsSync(join(out.path, 'project.db'))).toBe(true);
    expect(readFileSync(join(out.path, 'media', 'a.mp4'), 'utf8')).toBe('clip');
    expect(existsSync(join(out.path, 'tmp'))).toBe(false);
    expect(existsSync(join(out.path, LOCK_REL))).toBe(false);
    const db = openProjectDb(out.path, { migrationsFolder: join(migrations, 'project') });
    expect((db.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name).toBe('My Film');
    db.close();
    expect(existsSync(p.absPath)).toBe(true); // the film itself is untouched
  });

  it('an open film is copied consistently (rows still only in the WAL are in the copy)', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Open Film' });
    await r.ok('project.open', { id: p.id });
    await r.ok('project.rename', { id: p.id, name: 'Renamed Live' });
    const out = await r.ok<{ path: string }>('project.exportFolder', { projectId: p.id, destination: dest() });
    expect(existsSync(join(out.path, LOCK_REL))).toBe(false);
    expect(existsSync(join(out.path, 'project.db-wal'))).toBe(false);
    const db = openProjectDb(out.path, { migrationsFolder: join(migrations, 'project') });
    expect((db.sqlite.prepare('SELECT name FROM project').get() as { name: string }).name).toBe('Renamed Live');
    db.close();
  });

  it('a second export in the same second gets -2; no staging folder is left', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Twice' });
    const d = dest();
    const a = await r.ok<{ path: string }>('project.exportFolder', { projectId: p.id, destination: d });
    const b = await r.ok<{ path: string }>('project.exportFolder', { projectId: p.id, destination: d });
    expect(a.path).not.toBe(b.path);
    expect(readdirSync(d).length).toBe(2);
    expect(readdirSync(d).filter((n) => n.endsWith('.part'))).toEqual([]);
  });

  it('destination errors are as in export: missing folder, relative path, unknown film', async () => {
    const r = await boot();
    const p = await r.ok<Created>('project.create', { name: 'Err' });
    const missing = await r.call('project.exportFolder', { projectId: p.id, destination: join(dir, 'nope') });
    expect(missing.ok ? null : missing.error.code).toBe('export_destination_missing');
    const rel = await r.call('project.exportFolder', { projectId: p.id, destination: 'relative/dir' });
    expect(rel.ok ? null : rel.error.code).toBe('invalid_request');
    const unknown = await r.call('project.exportFolder', { projectId: '01HZZZZZZZZZZZZZZZZZZZZZZZ', destination: dest() });
    expect(unknown.ok ? null : unknown.error.code).toBe('invalid_request');
  });
});
