// style.update and scene.styleOverride (Task 2.04, S2-T02): style data without a node (W1), events, override save/clear.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-style-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  query<T>(type: string, payload: unknown): Promise<T>;
}

async function boot(name = 'Gen'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (await call('command', 'project.create', { name }, 'app') as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async query<T>(type: string, payload: unknown) {
      const r = await call('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code}`);
      return r.data as T;
    },
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}


const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);
const events = (r: Rig, type: string) => rows(r, 'SELECT payload_json FROM event WHERE type = ? ORDER BY seq', type).map((x) => JSON.parse(x['payload_json'] as string));

function addScene(r: Rig): string {
  const id = ulid();
  r.open.db.sqlite.prepare('INSERT INTO scene (id, order_key, folder_name, slugline) VALUES (?,?,?,?)').run(id, 'A', 'S001_room', 'INT. ROOM');
  return id;
}

describe('style commands', () => {
  it('are registered on the project stream with schemas', () => {
    for (const t of ['style.update', 'scene.styleOverride']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t]).toBeDefined();
    }
  });

  it('after script.approve and style.update the project has no style node and style_json holds the update (W1)', async () => {
    const r = await boot();
    const { versionId } = await r.ok<{ versionId: string }>('script.paste', { text: 'INT. ROOM - DAY' });
    await r.ok('script.approve', { versionId });
    const nodesBefore = rows(r, 'SELECT id FROM node ORDER BY id');
    const out = await r.ok<Record<string, unknown>>('style.update', { style: { lens: ' 35mm ', palette: '', freeText: 'Quiet' } });
    expect(out).toEqual({});
    expect(rows(r, "SELECT id FROM node WHERE type = 'style'")).toHaveLength(0);
    expect(rows(r, 'SELECT id FROM node ORDER BY id')).toEqual(nodesBefore);
    expect(JSON.parse(rows(r, 'SELECT style_json AS s FROM project')[0]!['s'] as string)).toEqual({ lens: '35mm', freeText: 'Quiet' });
    expect(events(r, 'node.upserted').filter((d) => d.type === 'style')).toHaveLength(0);
  });

  it('style.update twice replaces the block and writes no node', async () => {
    const r = await boot();
    await r.ok('style.update', { style: { lens: '35mm' } });
    await r.ok('style.update', { style: { lighting: 'dusk' } });
    expect(rows(r, "SELECT id FROM node WHERE type = 'style'")).toHaveLength(0);
    expect(JSON.parse(rows(r, 'SELECT style_json AS s FROM project')[0]!['s'] as string)).toEqual({ lighting: 'dusk' });
  });

  it('the node table no longer accepts a style node (migration 0002)', async () => {
    const r = await boot();
    const ins = r.open.db.sqlite.prepare("INSERT INTO node (id, type, canvas, idem_key, state, x, y, created_at, updated_at) VALUES (?, 'style', 'root', 'style', 'ready', 0, -560, 1, 1)");
    expect(() => ins.run(ulid())).toThrow(/CHECK/);
    const snap = await r.query<{ nodes: { type: string }[] }>('project.snapshot', {});
    expect(snap.nodes.some((n) => n.type === 'style')).toBe(false);
  });

  it('style.update emits project.updated {style}', async () => {
    const r = await boot();
    await r.ok('style.update', { style: { filmLook: '16mm' } });
    expect(events(r, 'project.updated').at(-1)).toMatchObject({ style: { filmLook: '16mm' } });
  });

  it('scene.styleOverride saves the override and emits scene.upserted {style_override}', async () => {
    const r = await boot();
    const id = addScene(r);
    await r.ok('scene.styleOverride', { sceneId: id, style: { lighting: ' noon ', lens: '' } });
    expect(JSON.parse(rows(r, 'SELECT style_override_json AS s FROM scene WHERE id = ?', id)[0]!['s'] as string)).toEqual({ lighting: 'noon' });
    expect(events(r, 'scene.upserted').at(-1)).toEqual({ style_override: { lighting: 'noon' } });
  });

  it('scene.styleOverride is refused once the scene is approved (W19)', async () => {
    const r = await boot();
    const id = addScene(r);
    r.open.db.sqlite.prepare('UPDATE scene SET approved_at = 5 WHERE id = ?').run(id);
    const res = await r.call('scene.styleOverride', { sceneId: id, style: { lens: '85mm' } });
    expect(res.ok).toBe(false);
    expect(res.ok ? '' : res.error.code).toBe('locked');
    expect(rows(r, 'SELECT style_override_json AS s FROM scene WHERE id = ?', id)[0]!['s']).toBeNull();
  });

  it('scene.styleOverride null (or an empty block) clears it', async () => {
    const r = await boot();
    const id = addScene(r);
    await r.ok('scene.styleOverride', { sceneId: id, style: { lens: '85mm' } });
    await r.ok('scene.styleOverride', { sceneId: id, style: null });
    expect(rows(r, 'SELECT style_override_json AS s FROM scene WHERE id = ?', id)[0]!['s']).toBeNull();
    expect(events(r, 'scene.upserted').at(-1)).toEqual({ style_override: null });
    await r.ok('scene.styleOverride', { sceneId: id, style: { lens: '85mm' } });
    await r.ok('scene.styleOverride', { sceneId: id, style: { lens: '  ' } });
    expect(rows(r, 'SELECT style_override_json AS s FROM scene WHERE id = ?', id)[0]!['s']).toBeNull();
  });

  it('scene.styleOverride on an unknown scene is invalid_request', async () => {
    const r = await boot();
    expect(code(await r.call('scene.styleOverride', { sceneId: ulid(), style: null }))).toBe('invalid_request');
  });
});
