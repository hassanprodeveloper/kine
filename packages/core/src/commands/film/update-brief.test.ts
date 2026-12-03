// film.updateBrief (S17-T03, DL-97 (2)).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';
import { styleSeedFor } from '../../film/presets';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-brief-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  app(type: string, payload: unknown): Promise<Result>;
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
    app: (type, payload) => call('command', type, payload, 'app'),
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


const brief = { type: 'drama', style: 'anime', aspectRatio: '16:9', tone: ['warm'], length: 'short' } as never;
const styleOf = (r: Rig) => JSON.parse(rows(r, 'SELECT style_json AS s FROM project')[0]!['s'] as string);

describe('film.updateBrief', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('film.updateBrief')?.stream).toBe('project');
  });

  it('applyStyle true stores the brief, re-seeds style_json and keeps scene overrides', async () => {
    const r = await boot();
    const id = addScene(r);
    await r.ok('scene.styleOverride', { sceneId: id, style: { lighting: 'noon' } });
    await r.ok('style.update', { style: { lens: 'old', freeText: 'old' } });
    await r.ok('film.updateBrief', { brief, applyStyle: true });
    expect(JSON.parse(rows(r, 'SELECT brief_json AS b FROM project')[0]!['b'] as string)).toEqual(brief);
    expect(styleOf(r)).toMatchObject({ lens: styleSeedFor(brief as never).lens });
    expect(styleOf(r).lens).not.toBe('old');
    expect(styleOf(r).freeText).toBeUndefined();
    expect(JSON.parse(rows(r, 'SELECT style_override_json AS s FROM scene WHERE id = ?', id)[0]!['s'] as string)).toEqual({ lighting: 'noon' });
  });

  it('applyStyle false stores the brief and leaves style_json', async () => {
    const r = await boot();
    await r.ok('style.update', { style: { lens: 'mine' } });
    await r.ok('film.updateBrief', { brief, applyStyle: false });
    expect(styleOf(r)).toEqual({ lens: 'mine' });
    expect(JSON.parse(rows(r, 'SELECT brief_json AS b FROM project')[0]!['b'] as string)).toEqual(brief);
  });

  it('emits project.updated with the brief (and style only when applied)', async () => {
    const r = await boot();
    await r.ok('film.updateBrief', { brief, applyStyle: false });
    expect(events(r, 'project.updated').at(-1)).toEqual({ brief });
    await r.ok('film.updateBrief', { brief, applyStyle: true });
    expect(events(r, 'project.updated').at(-1)).toMatchObject({ brief, style: expect.any(Object) });
  });

  it('adds a template guide revision (DL-97)', async () => {
    const r = await boot();
    await r.ok('film.updateBrief', { brief, applyStyle: false });
    await r.ok('film.updateBrief', { brief, applyStyle: false });
    expect(rows(r, 'SELECT source AS s FROM guide_rev').map((x) => x['s'])).toEqual(['template', 'template']);
  });

  it('is refused invalid_request when no film is open', async () => {
    const r = await boot();
    expect((await r.app('project.close', { id: r.projectId })).ok).toBe(true);
    const res = await r.call('film.updateBrief', { brief, applyStyle: true });
    expect(code(res)).toBe('invalid_request');
  });
});
