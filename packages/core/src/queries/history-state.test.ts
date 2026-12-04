// undo / redo (04 §9) through the real engine: node move, shot prompt, scene reorder; stack rules.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../test/fake-credentials';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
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



type H = { canUndo: boolean; canRedo: boolean };
const state = (r: Rig) => r.query<H>('history.state', { projectId: r.projectId });

describe('history.state query', () => {
  it('is false/false on open, canUndo after an undoable edit, canRedo after an undo', async () => {
    const r = await boot();
    // scene.create is not undoable, so the stack is still empty after boot.
    expect(await state(r)).toEqual({ canUndo: false, canRedo: false });
    const nodeId = (r.open.db.sqlite.prepare("SELECT id FROM node WHERE type = 'script'").get() as { id: string }).id;
    await r.ok('node.update', { id: nodeId, x: 500, y: 600 });
    expect(await state(r)).toEqual({ canUndo: true, canRedo: false });
    await r.ok('undo', { projectId: r.projectId });
    expect(await state(r)).toEqual({ canUndo: false, canRedo: true });
  });
});
