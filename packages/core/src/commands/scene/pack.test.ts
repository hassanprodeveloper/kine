// scene.pack (V8-T10, CT-03): registered, destructive meta; refusals write nothing.
import { describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

import { commandSchemas } from '@kine/schema';
import { discoverCommands } from '../registry';
import { meta } from './pack';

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



describe('scene.pack on a project', () => {
  async function seed(takes: boolean) {
    const r = await boot('Pack');
    const sc = r.scenes[0]!;
    const q = r.open.db.sqlite;
    q.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('nd','shots','c','k','ready',1,1)").run();
    const ids = [ulid(), ulid(), ulid()];
    ids.forEach((id, i) => {
      q.prepare("INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, spec_json) VALUES (?,?,?,?,5,'{}')").run(id, sc, `a${i}`, `s${i}`);
      q.prepare('INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES (?,?,?,?,?)').run(ulid(), 'nd', 'shot_video', id, takes && i === 1 ? 1 : 0);
    });
    return { r, sc, ids, q };
  }
  it('packs the previewed group; promptPreview then shows the cuts; a repeat is refused', async () => {
    const { r, sc, ids, q } = await seed(false);
    const prev = await r.query<{ groups: { shotIds: string[] }[] }>('scene.packPreview', { sceneId: sc });
    expect(prev.groups.map((g) => g.shotIds)).toEqual([ids]);
    const out = await r.ok<{ shotIds: string[]; removedShotIds: string[] }>('scene.pack', { sceneId: sc, groups: [ids] });
    expect(out).toEqual({ shotIds: [ids[0]], removedShotIds: [ids[1], ids[2]] });
    expect(q.prepare('SELECT COUNT(*) AS n FROM shot_cut WHERE shot_id = ?').get(ids[0])).toEqual({ n: 3 });
    expect(q.pragma('foreign_key_check')).toEqual([]);
    expect(q.prepare('SELECT COUNT(*) AS n FROM take').get()).toEqual({ n: 0 });
    const pp = await r.query<{ prompt?: string; text?: string }>('shot.promptPreview', { shotId: ids[0] });
    expect(JSON.stringify(pp)).toMatch(/Action not written yet/);
    expect((await r.call('scene.pack', { sceneId: sc, groups: [ids] }))).toMatchObject({ ok: false });
  });
  it('the previewed shot-id groups parse as a scene.pack payload and run; shot.promptPreview holds all three cut actions in order; counts unchanged', async () => {
    const { r, sc, ids, q } = await seed(false);
    const words = ['one', 'two', 'three'];
    ids.forEach((id, i) => q.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,refs_json) VALUES (?,?,1,0,5,?,'[]')").run(ulid(), id, `Action ${words[i]} here.`));
    const count = () => ['job', 'attempt', 'take'].map((t) => (q.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n);
    const n = count();
    const prev = await r.query<{ groups: { shotIds: string[] }[] }>('scene.packPreview', { sceneId: sc });
    const payload = commandSchemas['scene.pack'].payload.parse({ sceneId: sc, groups: prev.groups.map((g) => g.shotIds) });
    const res = await r.call('scene.pack', payload);
    expect(res.ok).toBe(true);
    expect(res.ok && res.data).toEqual({ shotIds: [ids[0]], removedShotIds: [ids[1], ids[2]] });
    const text = JSON.stringify(await r.query('shot.promptPreview', { shotId: ids[0] }));
    const at = words.map((w) => text.indexOf(`Action ${w} here.`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(count()).toEqual(n);
  });
  it('refuses has_takes and pack_changed without writing', async () => {
    const { r, sc, ids, q } = await seed(true);
    const res = await r.call('scene.pack', { sceneId: sc, groups: [ids] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.message).toMatch(/^has_takes:/);
    const { ids: ids2, r: r2, sc: sc2, q: q2 } = await seed(false);
    const res2 = await r2.call('scene.pack', { sceneId: sc2, groups: [[ids2[0]!, ids2[1]!]] });
    expect(res2.ok).toBe(false);
    if (!res2.ok) expect(res2.error.message).toMatch(/^pack_changed:/);
    expect(q.prepare('SELECT COUNT(*) AS n FROM shot').get()).toEqual({ n: 3 });
    expect(q2.prepare('SELECT COUNT(*) AS n FROM shot').get()).toEqual({ n: 3 });
  });
});

describe('scene.pack', () => {
  it('is registered on the project stream with schemas and destructive meta', () => {
    expect(discoverCommands().get('scene.pack')?.stream).toBe('project');
    expect(commandSchemas['scene.pack']).toBeDefined();
    expect(meta).toEqual({ riskClass: 'destructive', requiresApproval: true, reversible: false, spend: 'none' });
  });
  it('rejects a payload that is not ulids', () => {
    expect(commandSchemas['scene.pack'].payload.safeParse({ sceneId: 'x', groups: [['a']] }).success).toBe(false);
  });
});
