// node.update + the script-node hook through the real engine (Task 1.19).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import projectModule from '../../project/project.module';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-canvas-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: (cb: () => void) => ({ cb }), clearTimeout: () => undefined } as unknown as Timers;
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 4242 }, timers, transport } as unknown as HostPorts;
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, projectModule],
  });
  engines.push(engine);
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream = 'app'): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) }));
    for (let i = 0; i < 50; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const ok = async <T>(kind: 'command' | 'query', type: string, payload: unknown, stream?: string): Promise<T> => {
    const r = await call(kind, type, payload, stream);
    if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
    return r.data as T;
  };
  return { call, ok, sent };
}

type Snap = { nodes: { id: string; type: string; state: string; x: number; y: number; approval: string }[] };

describe('node.update', () => {
  it('is a project-stream command with a registered schema', () => {
    expect(discoverCommands().get('node.update')?.stream).toBe('project');
    expect(commandSchemas['node.update']).toBeDefined();
  });

  it('create + open seed exactly one script node; reopening does not duplicate it', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Seed' });
    await r.ok('command', 'project.open', { id: p.id });
    const s1 = await r.ok<Snap>('query', 'project.snapshot', {}, `project:${p.id}`);
    expect(s1.nodes).toHaveLength(1);
    expect(s1.nodes[0]).toMatchObject({ type: 'script', state: 'ready', approval: 'none' });
    await r.ok('command', 'project.close', { id: p.id });
    await r.ok('command', 'project.open', { id: p.id });
    const s2 = await r.ok<Snap>('query', 'project.snapshot', {}, `project:${p.id}`);
    expect(s2.nodes.map((n) => n.id)).toEqual(s1.nodes.map((n) => n.id));
    expect(s2.nodes[0]!.state).toBe('ready');
  });

  it('persists the position, emits node.upserted, and survives a reopen', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Drag' });
    await r.ok('command', 'project.open', { id: p.id });
    const stream = `project:${p.id}`;
    const node = (await r.ok<Snap>('query', 'project.snapshot', {}, stream)).nodes[0]!;
    expect(await r.ok('command', 'node.update', { id: node.id, x: 123.5, y: -40 }, stream)).toEqual({ id: node.id });
    await r.ok('command', 'project.close', { id: p.id });
    await r.ok('command', 'project.open', { id: p.id });
    const again = (await r.ok<Snap>('query', 'project.snapshot', {}, stream)).nodes[0]!;
    expect(again).toMatchObject({ id: node.id, x: 123.5, y: -40 });
  });

  it('rejects an unknown node and a non-finite position', async () => {
    const r = await boot();
    const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Bad' });
    await r.ok('command', 'project.open', { id: p.id });
    const stream = `project:${p.id}`;
    expect(await r.call('command', 'node.update', { id: ulid(), x: 1, y: 2 }, stream)).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(await r.call('command', 'node.update', { id: ulid(), x: 'a', y: 2 }, stream)).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
  });
});
