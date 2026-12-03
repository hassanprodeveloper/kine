// undo / redo (04 §9) through the real engine: node move, shot prompt, scene reorder; stack rules.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-gen-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  projects: ProjectService;
  app(type: string, payload: unknown): Promise<unknown>;
  call(type: string, payload: unknown): Promise<Result>;
  query<T>(type: string, payload: unknown): Promise<T>;
  /** The seeded scene ids, in order. */
  scenes: string[];
  ok<T>(type: string, payload: unknown): Promise<T>;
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
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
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
  const scenes: string[] = [];
  for (const slugline of ['INT. ROOM - DAY', 'EXT. ROOF - NIGHT']) {
    const r = (await call('command', 'scene.create', { slugline }, stream)) as Extract<Result, { ok: true }>;
    scenes.push((r.data as { id: string }).id);
  }
  return {
    projectId: created.id,
    open,
    projects,
    app: (type, payload) => call('command', type, payload, 'app'),
    call: (type, payload) => call('command', type, payload, stream),
    scenes,
    async query<T>(type: string, payload: unknown) {
      const r = await call('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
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
type H = { applied: string | null; canUndo: boolean; canRedo: boolean };
const hist = (r: Rig, type: 'undo' | 'redo') => r.ok<H>(type, { projectId: r.projectId });

async function setup() {
  const r = await boot();
  await r.ok('scene.approve', { sceneId: r.scenes[0] });
  await r.ok('scene.generateVideos', { sceneId: r.scenes[0] });
  const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId: r.scenes[0], prompt: 'A fox runs', durationSec: 4 });
  const nodeId = (rows(r, "SELECT id FROM node WHERE type = 'script'")[0] as { id: string }).id;
  return { r, shotId, nodeId };
}
const prompt = (r: Rig, id: string) => (rows(r, 'SELECT prompt_override AS p FROM shot WHERE id = ?', id)[0] as { p: string }).p;
const order = (r: Rig) => rows(r, 'SELECT id FROM scene ORDER BY order_key, id').map((x) => x.id);
const pos = (r: Rig, id: string) => rows(r, 'SELECT x, y FROM node WHERE id = ?', id)[0];

describe('undo / redo', () => {
  it('registers both commands', () => {
    for (const t of ['undo', 'redo']) expect(discoverCommands().get(t)?.stream).toBe('project');
  });

  it('three undos restore each prior state in reverse order; redo reapplies; a new edit clears redo', async () => {
    const { r, shotId, nodeId } = await setup();
    const x0 = pos(r, nodeId);
    const first = order(r);
    await r.ok('node.update', { id: nodeId, x: 500, y: 600 });
    await r.ok('shot.update', { shotId, prompt: 'A fox sleeps' });
    await r.ok('scene.reorder', { id: r.scenes[1], after: null });
    expect(order(r)).toEqual([r.scenes[1], r.scenes[0]]);

    expect(await hist(r, 'undo')).toMatchObject({ applied: 'scene.reorder', canUndo: true, canRedo: true });
    expect(order(r)).toEqual(first);
    expect(await hist(r, 'undo')).toMatchObject({ applied: 'shot.update' });
    expect(prompt(r, shotId)).toBe('A fox runs');
    expect(await hist(r, 'undo')).toMatchObject({ applied: 'node.update', canUndo: false });
    expect(pos(r, nodeId)).toEqual(x0);
    expect(await hist(r, 'undo')).toEqual({ applied: null, canUndo: false, canRedo: true });

    expect(await hist(r, 'redo')).toMatchObject({ applied: 'node.update' });
    expect(pos(r, nodeId)).toEqual({ x: 500, y: 600 });
    await hist(r, 'redo');
    expect(prompt(r, shotId)).toBe('A fox sleeps');
    await r.ok('node.update', { id: nodeId, x: 1, y: 2 });
    expect(await hist(r, 'redo')).toEqual({ applied: null, canUndo: true, canRedo: false });
  });

  it('emits the entity event of the reverted change', async () => {
    const { r, shotId } = await setup();
    await r.ok('shot.update', { shotId, prompt: 'B' });
    const seen: unknown[] = [];
    const off = r.open.events.on('shot.upserted', (e) => void seen.push(e));
    await hist(r, 'undo');
    off();
    expect(prompt(r, shotId)).toBe('A fox runs');
    expect(seen).toHaveLength(1);
  });

  it('never records an approval, and closing the project clears the stacks', async () => {
    const { r } = await setup();
    await r.ok('scene.approve', { sceneId: r.scenes[1] });
    expect(await hist(r, 'undo')).toMatchObject({ applied: null, canUndo: false });
    await r.ok('style.update', { style: { lens: '35mm' } });
    await r.app('project.close', { id: r.projectId });
    await r.app('project.open', { id: r.projectId });
    r.open = r.projects.current(r.projectId)!;
    expect(await hist(r, 'undo')).toMatchObject({ applied: null });
  });
});
