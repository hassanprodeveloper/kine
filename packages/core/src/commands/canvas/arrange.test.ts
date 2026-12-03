// canvas.arrange + node.place through the real engine (DL-74).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import { defineModule } from '../../modules';
import type { ProjectService } from '../../project/service';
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
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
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
    modules: [appDbModule, projectModule, probe],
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
  return { call, ok, sent, projects: () => projects };
}


type Row = { id: string; x: number; y: number };
const SZ = { w: 200, h: 100 };
const overlap = (a: Row, b: Row) => a.x < b.x + SZ.w && b.x < a.x + SZ.w && a.y < b.y + SZ.h && b.y < a.y + SZ.h;

async function setup() {
  const r = await boot();
  const p = await r.ok<{ id: string }>('command', 'project.create', { name: 'Arr' });
  await r.ok('command', 'project.open', { id: p.id });
  const stream = `project:${p.id}`;
  const open = r.projects().current(p.id)!;
  const ids = ['script', 'idea', 'scenes'].map(() => ulid());
  open.tx((tx) => {
    const kinds = ['script', 'idea', 'scenes'];
    ids.forEach((id, i) =>
      tx.sqlite
        .prepare("INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at) VALUES (?, ?, 'root', NULL, ?, 'ready', 'none', 0, 0, ?, 1)")
        .run(id, kinds[i], `k-${id}`, 10 + i),
    );
  });
  const rows = () => open.tx((tx) => tx.sqlite.prepare("SELECT id, x, y FROM node WHERE canvas = 'root'").all() as Row[]);
  return { r, stream, ids, rows, open };
}

describe('canvas.arrange', () => {
  it('registers on the project stream', () => {
    expect(discoverCommands().get('canvas.arrange')?.stream).toBe('project');
    expect(commandSchemas['canvas.arrange']).toBeDefined();
    expect(commandSchemas['node.place']).toBeDefined();
  });

  it('separates every rectangle, points edges right, emits one upsert per moved node, ignores unknown ids', async () => {
    const { r, stream, ids, rows, open } = await setup();
    const all = rows().map((n) => n.id);
    const emitted: unknown[][] = [];
    const orig = open.events.emit.bind(open.events);
    open.events.emit = ((evs: unknown[], o: unknown) => (emitted.push(evs), (orig as (a: unknown, b: unknown) => unknown)(evs, o))) as typeof open.events.emit;
    const res = await r.ok<{ moved: number }>(
      'command',
      'canvas.arrange',
      { nodes: [...all.map((id) => ({ id, ...SZ })), { id: ulid(), ...SZ }], edges: [{ from: ids[1]!, to: ids[0]! }, { from: ids[0]!, to: ids[2]! }] },
      stream,
    );
    const rs = rows();
    for (const a of rs) for (const b of rs) if (a.id < b.id) expect(overlap(a, b)).toBe(false);
    const at = (id: string) => rs.find((n) => n.id === id)!;
    expect(at(ids[1]!).x + SZ.w).toBeLessThanOrEqual(at(ids[0]!).x);
    expect(at(ids[0]!).x + SZ.w).toBeLessThanOrEqual(at(ids[2]!).x);
    expect(res.moved).toBeGreaterThan(0);
    expect(emitted.flat().filter((e) => (e as { type: string }).type === 'node.upserted')).toHaveLength(res.moved);
  });

  it('is one transaction: a failure part-way leaves positions untouched', async () => {
    const { r, stream, ids, rows, open } = await setup();
    const snapshot = JSON.stringify(rows());
    open.tx((tx) => tx.sqlite.exec("CREATE TRIGGER boom BEFORE UPDATE ON node WHEN NEW.type = 'scenes' BEGIN SELECT RAISE(ABORT, 'boom'); END"));
    const res = await r.call('command', 'canvas.arrange', { nodes: rows().map((n) => ({ id: n.id, ...SZ })), edges: [{ from: ids[1]!, to: ids[0]! }] }, stream);
    expect(res.ok).toBe(false);
    expect(JSON.stringify(rows())).toBe(snapshot);
  });

  it('rejects non-positive sizes', async () => {
    const { r, stream, ids } = await setup();
    expect(await r.call('command', 'canvas.arrange', { nodes: [{ id: ids[0]!, w: 0, h: 5 }], edges: [] }, stream)).toMatchObject({ ok: false });
  });
});

describe('node.place', () => {
  it('keeps a free spot and moves an occupied one to the nearest free spot', async () => {
    const { r, stream, ids, rows, open } = await setup();
    open.tx((tx) => {
      const u = tx.sqlite.prepare('UPDATE node SET x = ?, y = ? WHERE id = ?');
      u.run(0, 0, ids[0]!);
      u.run(1000, 1000, ids[1]!);
      u.run(0, 0, ids[2]!);
    });
    const nodes = ids.map((id) => ({ id, ...SZ }));
    const free = await r.ok<Row>('command', 'node.place', { id: ids[1]!, x: 1000, y: 1000, nodes }, stream);
    expect(free).toMatchObject({ x: 1000, y: 1000 });
    const moved = await r.ok<Row>('command', 'node.place', { id: ids[2]!, x: 10, y: 10, nodes }, stream);
    expect(overlap(moved, { id: 'a', x: 0, y: 0 })).toBe(false);
    expect(rows().find((n) => n.id === ids[2])).toMatchObject({ x: moved.x, y: moved.y });
  });

  it('does not treat unlisted nodes as obstacles', async () => {
    const { r, stream, ids, open } = await setup();
    open.tx((tx) => tx.sqlite.prepare('UPDATE node SET x = 0, y = 0').run());
    const res = await r.ok<Row>('command', 'node.place', { id: ids[2]!, x: 0, y: 0, nodes: [{ id: ids[2]!, ...SZ }] }, stream);
    expect(res).toMatchObject({ x: 0, y: 0 });
  });
});
