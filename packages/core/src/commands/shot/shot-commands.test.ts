// scene.createVideos, shot.create, shot.update and scene.snapshot (Task 1.24, 04 §2 node-first).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope, type ModelManifest } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { catalogModules } from '../../catalog.module';
import { durationProblem } from './create';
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

describe('scene.createVideos', () => {
  it('registers commands, with schemas', () => {
    for (const t of ['scene.createVideos', 'shot.create', 'shot.update']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t as keyof typeof commandSchemas]).toBeDefined();
    }
  });

  it('inserts one shots node (node-first), links the scene and answers existing on a repeat', async () => {
    const r = await boot();
    const a = await r.ok<{ shotsNodeId: string; existing: boolean }>('scene.createVideos', { sceneId: r.scenes[1] });
    expect(a.existing).toBe(false);
    const b = await r.ok<{ shotsNodeId: string; existing: boolean }>('scene.createVideos', { sceneId: r.scenes[1] });
    expect(b).toEqual({ shotsNodeId: a.shotsNodeId, existing: true });
    expect(rows(r, "SELECT * FROM node WHERE type = 'shots'")).toHaveLength(1);
    expect(rows(r, "SELECT * FROM node WHERE type = 'shots'")[0]).toMatchObject({
      id: a.shotsNodeId, canvas: 'root', ref_id: r.scenes[1], idem_key: `shots:${r.scenes[1]}`, state: 'ready', approval: 'none', x: 1640, y: 382,
    });
    expect(rows(r, 'SELECT shots_node_id FROM scene WHERE id = ?', r.scenes[1])[0]).toEqual({ shots_node_id: a.shotsNodeId });
  });

  it('rejects an unknown scene as invalid_request', async () => {
    const r = await boot();
    expect(await err(r, 'scene.createVideos', { sceneId: ulid() })).toBe('invalid_request');
  });
});

describe('shot.create', () => {
  it('writes the shot and its card on the Shots node with the minimal ShotSpec (Q-1-19), and no node (W22)', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.createVideos', { sceneId });
    const nodesBefore = rows(r, 'SELECT id FROM node ORDER BY id');
    const out = await r.ok<{ shotId: string; nodeId: string; cardId: string }>('shot.create', { sceneId, prompt: 'A fox runs', durationSec: 4 });
    const shot = rows(r, 'SELECT * FROM shot')[0]!;
    expect(shot).toMatchObject({ id: out.shotId, scene_id: sceneId, folder_name: 'SH01', duration_sec: 4, model_id: null, prompt_override: 'A fox runs', status: 'ready_to_generate', settings_json: '{}' });
    expect(JSON.parse(shot.spec_json as string)).toEqual({
      subjectAction: 'A fox runs', shotSize: null, cameraAngle: null, cameraMovement: null, lens: null, lighting: null, mood: null,
      environment: null, dialogue: [], sound: null, durationSec: 4, references: [], continuityNotes: null, negative: null,
    });
    // No node is written: no `shot` node and nothing on a `scene:<id>` canvas.
    expect(rows(r, 'SELECT id FROM node ORDER BY id')).toEqual(nodesBefore);
    expect(rows(r, "SELECT * FROM node WHERE type = 'shot' OR canvas <> 'root'")).toEqual([]);
    expect(out.nodeId).toBe(shotsNodeId);
    expect(rows(r, 'SELECT * FROM card')[0]).toMatchObject({ id: out.cardId, node_id: shotsNodeId, kind: 'shot_video', shot_id: out.shotId, take_count: 0 });
    // The second shot takes the next folder; its card sits on the same Shots node.
    const second = await r.ok<{ nodeId: string; cardId: string }>('shot.create', { sceneId, prompt: 'It stops', durationSec: 6 });
    expect(rows(r, 'SELECT folder_name FROM shot ORDER BY order_key').map((x) => x.folder_name)).toEqual(['SH01', 'SH02']);
    expect(second.nodeId).toBe(shotsNodeId);
    expect(rows(r, 'SELECT node_id FROM card WHERE id = ?', second.cardId)[0]).toEqual({ node_id: shotsNodeId });
    expect(rows(r, 'SELECT id FROM node ORDER BY id')).toEqual(nodesBefore);
  });

  it('emits the shot and card upserts and no node event', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.createVideos', { sceneId });
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    const { shotId, cardId } = await r.ok<{ shotId: string; cardId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    const events = rows(r, 'SELECT type, entity_id, payload_json FROM event WHERE seq > ? ORDER BY seq', before);
    expect(events.map((e) => [e['type'], e['entity_id']])).toEqual([['shot.upserted', shotId], ['card.upserted', cardId]]);
    expect(JSON.parse(events[1]!['payload_json'] as string)).toMatchObject({ node_id: shotsNodeId, kind: 'shot_video', shot_id: shotId });
  });

  it('refuses a scene without a shots node, an out-of-range duration and a blank prompt', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    expect(await err(r, 'shot.create', { sceneId, prompt: 'x', durationSec: 4 })).toBe('invalid_request');
    await r.ok('scene.createVideos', { sceneId });
    expect(await err(r, 'shot.create', { sceneId, prompt: 'x', durationSec: 3 })).toBe('preflight_failed');
    expect(await err(r, 'shot.create', { sceneId, prompt: 'x', durationSec: 31 })).toBe('preflight_failed');
    expect(await err(r, 'shot.create', { sceneId, prompt: 'x', durationSec: 4.5 })).toBe('preflight_failed');
    expect(await err(r, 'shot.create', { sceneId, prompt: '   ', durationSec: 5 })).toBe('invalid_request');
    expect(await err(r, 'shot.create', { sceneId: ulid(), prompt: 'x', durationSec: 5 })).toBe('invalid_request');
    expect(rows(r, 'SELECT * FROM shot')).toHaveLength(0);
    expect(rows(r, "SELECT * FROM node WHERE type = 'shot'")).toHaveLength(0);
    expect(rows(r, 'SELECT * FROM card')).toHaveLength(0);
  });
});

describe('durationProblem', () => {
  const seedance = catalogModules['./providers/byteplus/models/seedance-2-5.ts'] as { manifest: ModelManifest };
  it('rejects 4.5 s on Seedance (the duration param has step 1) and accepts whole seconds', () => {
    expect(durationProblem(seedance.manifest, 4.5)).toContain('steps of 1');
    expect(durationProblem(seedance.manifest, 5)).toBeNull();
    expect(durationProblem(seedance.manifest, 3)).toContain('4 to 30');
  });
  it('applies no step check when neither the capability nor the param has a step', () => {
    const noStep: ModelManifest = { ...seedance.manifest, params: seedance.manifest.params.map((p) => ({ ...p, step: undefined })) };
    expect(durationProblem(noStep, 4.5)).toBeNull();
    expect(durationProblem(noStep, 31)).toContain('4 to 30');
  });
  it('prefers the capability step and honours an allowed list', () => {
    const m = (durations: ModelManifest['capabilities']['durations']): ModelManifest => ({ ...seedance.manifest, capabilities: { ...seedance.manifest.capabilities, durations } });
    expect(durationProblem(m({ min: 4, max: 30, step: 2, auto: false }), 5)).toContain('steps of 2');
    expect(durationProblem(m({ min: 4, max: 30, step: 2, auto: false }), 6)).toBeNull();
    expect(durationProblem(m({ min: 4, max: 12, allowed: [4, 8, 12], auto: false }), 6)).toContain('4, 8, 12');
  });
});

describe('shot.update', () => {
  it('changes prompt and duration, keeping the spec in step', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    await r.ok('scene.createVideos', { sceneId });
    const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    await r.ok('shot.update', { shotId, prompt: 'B', durationSec: 12 });
    const shot = rows(r, 'SELECT * FROM shot')[0]!;
    expect(shot).toMatchObject({ prompt_override: 'B', duration_sec: 12 });
    expect(JSON.parse(shot.spec_json as string)).toMatchObject({ subjectAction: 'B', durationSec: 12 });
  });

  it('rejects unknown ids (invalid_request) and bad durations (preflight_failed) without changing the row', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    await r.ok('scene.createVideos', { sceneId });
    const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    expect(await err(r, 'shot.update', { shotId: ulid(), prompt: 'x' })).toBe('invalid_request');
    expect(await err(r, 'shot.update', { shotId, durationSec: 99 })).toBe('preflight_failed');
    expect(rows(r, 'SELECT duration_sec FROM shot')[0]).toEqual({ duration_sec: 4 });
  });
});

describe('scene.snapshot', () => {
  it('returns a new shot, its card on the Shots node, its takes and attempts, and no nodes (W22)', async () => {
    const r = await boot();
    const [a, b] = r.scenes as [string, string];
    await r.ok('scene.createVideos', { sceneId: a });
    await r.ok('scene.createVideos', { sceneId: b });
    const { shotId, cardId } = await r.ok<{ shotId: string; cardId: string }>('shot.create', { sceneId: a, prompt: 'A', durationSec: 5 });
    await r.ok('shot.create', { sceneId: b, prompt: 'other scene', durationSec: 5 });
    const shotsNodeA = rows(r, 'SELECT shots_node_id AS s FROM scene WHERE id = ?', a)[0]!['s'];
    const snap = await r.query<{ nodes: unknown[]; shots: { id: string; spec: object }[]; cards: { id: string; node_id: string }[]; takes: unknown[]; attempts: unknown[] }>('scene.snapshot', { sceneId: a });
    expect(snap.nodes).toEqual([]);
    expect(snap.shots.map((s) => s.id)).toEqual([shotId]);
    expect(snap.cards.map((c) => [c.id, c.node_id])).toEqual([[cardId, shotsNodeA]]);
    expect(snap.takes).toEqual([]);
    expect(snap.attempts).toEqual([]);
    // A take and its attempt on the new card come back through the card's `shot_id`, not through a node.
    const takeId = ulid();
    const attemptId = ulid();
    r.open.db.sqlite.prepare("INSERT INTO take (id, card_id, number, kind, request_json, status, created_at) VALUES (?,?,1,'standard','{}','waiting',1)").run(takeId, cardId);
    r.open.db.sqlite.prepare("INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?,?,1,'user','waiting',1)").run(attemptId, takeId);
    const again = await r.query<{ nodes: unknown[]; takes: { id: string; card_id: string }[]; attempts: { id: string; take_id: string }[] }>('scene.snapshot', { sceneId: a });
    expect(again.nodes).toEqual([]);
    expect(again.takes.map((t) => [t.id, t.card_id])).toEqual([[takeId, cardId]]);
    expect(again.attempts.map((x) => [x.id, x.take_id])).toEqual([[attemptId, takeId]]);
  });

  it('rejects an unknown scene as invalid_request', async () => {
    const r = await boot();
    const res = await (async () => {
      try {
        await r.query('scene.snapshot', { sceneId: ulid() });
        return 'ok';
      } catch (e) {
        return String(e);
      }
    })();
    expect(res).toContain('invalid_request');
  });
});
