// shot.delete / shot.reorder (V17-T07, B-M1).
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


const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const err = async (r: Rig, type: string, payload: unknown) => {
  const res = await r.call(type, payload);
  if (res.ok) throw new Error(`${type} unexpectedly succeeded`);
  return res.error.code;
};


async function withShots(n: number): Promise<{ r: Rig; sceneId: string; ids: string[] }> {
  const r = await boot();
  const sceneId = r.scenes[0]!;
  await r.ok('scene.approve', { sceneId });
  await r.ok('scene.generateVideos', { sceneId });
  const ids: string[] = [];
  for (let i = 0; i < n; i++) ids.push((await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: `S${i}`, durationSec: 4 })).shotId);
  return { r, sceneId, ids };
}
const order = (r: Rig, sceneId: string) => rows(r, 'SELECT id FROM shot WHERE scene_id = ? ORDER BY order_key, id', sceneId).map((x) => x['id'] as string);
const chain = (r: Rig, id: string) => rows(r, 'SELECT chain_prev AS c FROM shot WHERE id = ?', id)[0]!['c'];

describe('shot.delete', () => {
  it('registers with meta', () => {
    expect(discoverCommands().get('shot.delete')?.stream).toBe('project');
    expect(discoverCommands().get('shot.reorder')?.stream).toBe('project');
  });

  it('removes the shot, card, cuts, looks and stage rows, clears the next chain flag and emits shot.removed', async () => {
    const { r, ids } = await withShots(2);
    r.open.db.sqlite.prepare('UPDATE shot SET chain_prev = 1 WHERE id = ?').run(ids[1]);
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    await r.ok('shot.delete', { id: ids[0] });
    expect(rows(r, 'SELECT id FROM shot WHERE id = ?', ids[0])).toEqual([]);
    expect(rows(r, 'SELECT id FROM card WHERE shot_id = ?', ids[0])).toEqual([]);
    expect(rows(r, 'SELECT shot_id FROM shot_cut WHERE shot_id = ?', ids[0])).toEqual([]);
    expect(rows(r, 'SELECT shot_id FROM shot_look WHERE shot_id = ?', ids[0])).toEqual([]);
    expect(rows(r, "SELECT id FROM stage_record WHERE subject_type = 'shot' AND subject_id = ?", ids[0])).toEqual([]);
    expect(chain(r, ids[1]!)).toBe(0);
    const ev = rows(r, 'SELECT type, entity_id FROM event WHERE seq > ? ORDER BY seq', before).map((e) => [e['type'], e['entity_id']]);
    expect(ev).toContainEqual(['shot.upserted', ids[1]]);
    expect(ev).toContainEqual(['shot.removed', ids[0]]);
  });

  it('is refused locked for an approved shot and for a shot with a take, and changes nothing', async () => {
    const { r, ids } = await withShots(2);
    r.open.db.sqlite.prepare("UPDATE shot SET status = 'approved', approved_at = 1 WHERE id = ?").run(ids[0]);
    expect(await err(r, 'shot.delete', { id: ids[0] })).toBe('locked');
    const card = rows(r, 'SELECT id FROM card WHERE shot_id = ?', ids[1])[0]!['id'];
    r.open.db.sqlite.prepare("INSERT INTO take (id, card_id, number, kind, request_json, status, created_at, deleted_at) VALUES (?,?,1,'draft','{}','ready',1,5)").run(ulid(), card);
    const res = await r.call('shot.delete', { id: ids[1] });
    expect(res.ok ? '' : res.error.message).toBe('the shot has takes and cannot be deleted');
    expect(rows(r, 'SELECT id FROM shot')).toHaveLength(2);
    expect(rows(r, 'SELECT id FROM card')).toHaveLength(2);
    expect(rows(r, 'SELECT id FROM take')).toHaveLength(1);
  });

  it('refuses an unknown shot', async () => {
    const { r } = await withShots(0);
    expect(await err(r, 'shot.delete', { id: ulid() })).toBe('invalid_request');
  });
});

describe('shot.reorder', () => {
  it('moves to first and after another shot, emits shot.reordered, refuses another scene and an approved shot', async () => {
    const { r, sceneId, ids } = await withShots(3);
    const [a, b, c] = ids as [string, string, string];
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    await r.ok('shot.reorder', { id: c, after: null });
    expect(order(r, sceneId)).toEqual([c, a, b]);
    expect(rows(r, 'SELECT type, entity_id FROM event WHERE seq > ? ORDER BY seq', before).map((e) => [e['type'], e['entity_id']])).toContainEqual(['shot.reordered', c]);
    await r.ok('shot.reorder', { id: c, after: a });
    expect(order(r, sceneId)).toEqual([a, c, b]);
    await r.ok('shot.reorder', { id: a, after: b });
    expect(order(r, sceneId)).toEqual([c, b, a]);

    const other = (await r.ok<{ id: string }>('scene.create', { slugline: 'X' })).id;
    await r.ok('scene.approve', { sceneId: other });
    await r.ok('scene.generateVideos', { sceneId: other });
    const foreign = (await r.ok<{ shotId: string }>('shot.create', { sceneId: other, prompt: 'F', durationSec: 4 })).shotId;
    expect(await err(r, 'shot.reorder', { id: a, after: foreign })).toBe('invalid_request');
    r.open.db.sqlite.prepare("UPDATE shot SET status = 'approved', approved_at = 1 WHERE id = ?").run(a);
    expect(await err(r, 'shot.reorder', { id: a, after: null })).toBe('locked');
  });

  it('clears chain_prev on the moved shot and the shots following its old and new places', async () => {
    const { r, ids } = await withShots(4);
    const [a, b, c, d] = ids as [string, string, string, string];
    r.open.db.sqlite.prepare('UPDATE shot SET chain_prev = 1 WHERE id IN (?,?,?)').run(b, c, d);
    await r.ok('shot.reorder', { id: b, after: c }); // a c b d: b moved, c followed old place, d follows new place
    expect([chain(r, a), chain(r, b), chain(r, c), chain(r, d)]).toEqual([0, 0, 0, 0]);
  });

  it('undo restores the order only (the cleared chain_prev stays cleared); redo reapplies', async () => {
    const { r, sceneId, ids } = await withShots(3);
    const [a, b, c] = ids as [string, string, string];
    r.open.db.sqlite.prepare('UPDATE shot SET chain_prev = 1 WHERE id = ?').run(c);
    await r.ok('shot.reorder', { id: c, after: null });
    expect(chain(r, c)).toBe(0);
    await r.ok('undo', { projectId: r.projectId });
    expect(order(r, sceneId)).toEqual([a, b, c]);
    expect(chain(r, c)).toBe(0);
    await r.ok('redo', { projectId: r.projectId });
    expect(order(r, sceneId)).toEqual([c, a, b]);
  });
});
