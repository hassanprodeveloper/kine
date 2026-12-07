// scene.generateVideos, shot.create and shot.update (Task 1.24, 04 §2 node-first); no scene query is left (S2-T04e).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, querySchemas, type Envelope, type ModelManifest } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { catalogModules } from '../../catalog.module';
import { durationProblem } from './create';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverQueries } from '../../queries/registry';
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

describe('scene.generateVideos', () => {
  it('registers commands, with schemas', () => {
    for (const t of ['scene.generateVideos', 'shot.create', 'shot.update']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t as keyof typeof commandSchemas]).toBeDefined();
    }
  });

  it('inserts one shots node (node-first), links the scene and answers the existing node with created false on a repeat', async () => {
    const r = await boot();
    await r.ok('scene.approve', { sceneId: r.scenes[1] });
    const a = await r.ok<{ shotsNodeId: string; created: boolean }>('scene.generateVideos', { sceneId: r.scenes[1] });
    expect(a.created).toBe(true);
    const b = await r.ok<{ shotsNodeId: string; created: boolean }>('scene.generateVideos', { sceneId: r.scenes[1] });
    expect(b).toEqual({ shotsNodeId: a.shotsNodeId, created: false });
    expect(rows(r, "SELECT * FROM node WHERE type = 'shots'")).toHaveLength(1);
    expect(rows(r, "SELECT * FROM node WHERE type = 'shots'")[0]).toMatchObject({
      id: a.shotsNodeId, canvas: 'root', ref_id: r.scenes[1], idem_key: `shots:${r.scenes[1]}`, state: 'preparing', approval: 'none', x: 1640, y: 382,
    });
    expect(rows(r, 'SELECT shots_node_id FROM scene WHERE id = ?', r.scenes[1])[0]).toEqual({ shots_node_id: a.shotsNodeId });
  });

  it('rejects an unknown scene as invalid_request', async () => {
    const r = await boot();
    expect(await err(r, 'scene.generateVideos', { sceneId: ulid() })).toBe('invalid_request');
  });
});

describe('shot.create', () => {
  it('writes the shot and its card on the Shots node with the minimal ShotSpec (Q-1-19), and no node (W22)', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    await r.ok('scene.approve', { sceneId });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId });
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
    await r.ok('scene.approve', { sceneId });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId });
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    const { shotId, cardId } = await r.ok<{ shotId: string; cardId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    const events = rows(r, 'SELECT type, entity_id, payload_json FROM event WHERE seq > ? ORDER BY seq', before);
    expect(events.map((e) => [e['type'], e['entity_id']])).toEqual([['shot.upserted', shotId], ['card.upserted', cardId], ['stage.updated', expect.any(String)]]);
    expect(JSON.parse(events[1]!['payload_json'] as string)).toMatchObject({ node_id: shotsNodeId, kind: 'shot_video', shot_id: shotId });
  });

  it('refuses a scene without a shots node, an out-of-range duration and a blank prompt', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    expect(await err(r, 'shot.create', { sceneId, prompt: 'x', durationSec: 4 })).toBe('invalid_request');
    await r.ok('scene.approve', { sceneId });
    await r.ok('scene.generateVideos', { sceneId });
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
    await r.ok('scene.approve', { sceneId });
    await r.ok('scene.generateVideos', { sceneId });
    const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    await r.ok('shot.update', { shotId, prompt: 'B', durationSec: 12 });
    const shot = rows(r, 'SELECT * FROM shot')[0]!;
    expect(shot).toMatchObject({ prompt_override: 'B', duration_sec: 12 });
    expect(JSON.parse(shot.spec_json as string)).toMatchObject({ subjectAction: 'B', durationSec: 12 });
  });

  it('shot.create inserts one cut equal to the spec (V7-T13)', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    await r.ok('scene.approve', { sceneId });
    await r.ok('scene.generateVideos', { sceneId });
    const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    expect(rows(r, 'SELECT ord, start_sec, end_sec, action, framing, refs_json FROM shot_cut WHERE shot_id = ?', shotId)).toEqual([{ ord: 1, start_sec: 0, end_sec: 4, action: 'A', framing: null, refs_json: '[]' }]);
  });

  it('shot.update keeps the cuts in step (V7-T13)', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    await r.ok('scene.approve', { sceneId });
    await r.ok('scene.generateVideos', { sceneId });
    const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    const cuts = () => rows(r, 'SELECT ord, start_sec, end_sec, action FROM shot_cut WHERE shot_id = ? ORDER BY ord', shotId);
    await r.ok('shot.update', { shotId, prompt: 'B', durationSec: 6 });
    expect(cuts()).toEqual([{ ord: 1, start_sec: 0, end_sec: 6, action: 'B' }]);
    expect(JSON.parse(rows(r, 'SELECT spec_json FROM shot')[0]!['spec_json'] as string)).toMatchObject({ subjectAction: 'B', durationSec: 6 });
    // clearOverride nulls it, undo restores
    expect(await err(r, 'shot.update', { shotId, prompt: 'x', clearOverride: true })).toBe('invalid_request');
    await r.ok('shot.update', { shotId, clearOverride: true });
    expect(rows(r, 'SELECT prompt_override FROM shot')[0]).toEqual({ prompt_override: null });
    await r.ok('undo', { projectId: r.projectId });
    expect(rows(r, 'SELECT prompt_override FROM shot')[0]).toEqual({ prompt_override: 'B' });
    // three cuts
    await r.ok('shot.setCuts', { shotId, cuts: [1, 2, 3].map((o) => ({ ord: o, startSec: (o - 1) * 4, endSec: o * 4, framing: null, angle: null, move: null, action: `c${o}`, dialogue: null, refs: [] })) });
    const before = JSON.stringify([cuts(), rows(r, 'SELECT * FROM shot')]);
    const res = await r.call('shot.update', { shotId, prompt: 'Z' });
    expect(res.ok).toBe(false);
    if (!res.ok) expect([res.error.code, res.error.message.startsWith('multi_cut:')]).toEqual(['invalid_request', true]);
    expect(JSON.stringify([cuts(), rows(r, 'SELECT * FROM shot')])).toBe(before);
    await r.ok('shot.update', { shotId, durationSec: 14 });
    expect(cuts().map((c) => c['end_sec'])).toEqual([4, 8, 14]);
    const refused = await r.call('shot.update', { shotId, durationSec: 8 });
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.error.message.startsWith('cuts_tiling:')).toBe(true);
    expect(cuts().map((c) => c['end_sec'])).toEqual([4, 8, 14]);
  });

  it('rejects unknown ids (invalid_request) and bad durations (preflight_failed) without changing the row', async () => {
    const r = await boot();
    const sceneId = r.scenes[0]!;
    await r.ok('scene.approve', { sceneId });
    await r.ok('scene.generateVideos', { sceneId });
    const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec: 4 });
    expect(await err(r, 'shot.update', { shotId: ulid(), prompt: 'x' })).toBe('invalid_request');
    expect(await err(r, 'shot.update', { shotId, durationSec: 99 })).toBe('preflight_failed');
    expect(rows(r, 'SELECT duration_sec FROM shot')[0]).toEqual({ duration_sec: 4 });
  });
});

describe('shot.update modelId and settings, shot.updateMany (DL-93)', () => {
  async function shotIn(r: Rig, sceneId: string, durationSec = 4): Promise<string> {
    return (await r.ok<{ shotId: string }>('shot.create', { sceneId, prompt: 'A', durationSec })).shotId;
  }
  async function ready(r: Rig, sceneId: string): Promise<void> {
    await r.ok('scene.approve', { sceneId });
    await r.ok('scene.generateVideos', { sceneId });
  }
  const modelOf = (r: Rig, id: string) => rows(r, 'SELECT model_id FROM shot WHERE id = ?', id)[0]!['model_id'];

  it('sets, changes and clears modelId, emitting the shot upsert', async () => {
    const r = await boot();
    await ready(r, r.scenes[0]!);
    const shotId = await shotIn(r, r.scenes[0]!);
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    await r.ok('shot.update', { shotId, modelId: 'seedance-2.5' });
    expect(modelOf(r, shotId)).toBe('seedance-2.5');
    const ev = rows(r, 'SELECT type, entity_id, payload_json FROM event WHERE seq > ?', before);
    expect(ev.map((e) => [e['type'], e['entity_id']]).filter((e) => e[0] === 'shot.upserted')).toEqual([['shot.upserted', shotId]]);
    expect(ev.map((e) => e['type'])).toEqual(['shot.upserted', 'stage.updated']); // V13-T08: the shot stage goes needs_review
    expect(JSON.parse(ev[0]!['payload_json'] as string)).toMatchObject({ model_id: 'seedance-2.5' });
    await r.ok('shot.update', { shotId, modelId: 'seedance-2.0' });
    expect(modelOf(r, shotId)).toBe('seedance-2.0');
    await r.ok('shot.update', { shotId, modelId: null });
    expect(modelOf(r, shotId)).toBeNull();
  });

  it('a settings or model change marks that shot stage needs_review, no other shot (V13-T08)', async () => {
    const r = await boot();
    await ready(r, r.scenes[0]!);
    const a = await shotIn(r, r.scenes[0]!);
    const b = await shotIn(r, r.scenes[0]!);
    for (const id of [a, b]) r.open.db.sqlite.prepare("INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES (?, ?, 'shot', ?, 'shot', 'confirmed', 1) ON CONFLICT (project_id, subject_type, subject_id, stage) DO UPDATE SET status = 'confirmed'").run(ulid(), r.projectId, id);
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    await r.ok('shot.update', { shotId: a, modelId: 'seedance-2.5' });
    const st = (id: string) => rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'shot'", id)[0]!['status'];
    expect(st(a)).toBe('needs_review');
    expect(st(b)).toBe('confirmed');
    const ev = rows(r, 'SELECT type, payload_json FROM event WHERE seq > ?', before).filter((e) => e['type'] === 'stage.updated');
    expect(ev).toHaveLength(1);
    expect(JSON.parse(ev[0]!['payload_json'] as string)).toMatchObject({ subjectId: a, status: 'needs_review', reason: 'invalidated' });
  });

  it('refuses an unknown id and an image model', async () => {
    const r = await boot();
    await ready(r, r.scenes[0]!);
    const shotId = await shotIn(r, r.scenes[0]!);
    expect(await err(r, 'shot.update', { shotId, modelId: 'nope-1' })).toBe('invalid_request');
    expect(await err(r, 'shot.update', { shotId, modelId: 'seedream-5.5' })).toBe('invalid_request');
    expect(modelOf(r, shotId)).toBeNull();
  });

  it('re-runs the duration check against the new model', async () => {
    const r = await boot();
    await ready(r, r.scenes[0]!);
    const shotId = await shotIn(r, r.scenes[0]!);
    expect(await err(r, 'shot.update', { shotId, modelId: 'minimax-h3-max' })).toBe('preflight_failed');
    expect(modelOf(r, shotId)).toBeNull();
    await r.ok('shot.update', { shotId, modelId: 'seedance-2.5' });
    await r.ok('shot.update', { shotId, durationSec: 20 });
    expect(await err(r, 'shot.update', { shotId, modelId: 'seedance-2.0' })).toBe('preflight_failed');
    expect(modelOf(r, shotId)).toBe('seedance-2.5');
  });

  it('refuses a bad settings key or value naming the key; a valid resolution is stored, merged and sent by card.generate', async () => {
    const r = await boot();
    await ready(r, r.scenes[0]!);
    const shotId = await shotIn(r, r.scenes[0]!);
    await r.ok('shot.update', { shotId, modelId: 'seedance-2.0' });
    const bad = await r.call('shot.update', { shotId, settings: { bogus: 1 } });
    expect(bad).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(JSON.stringify(bad)).toContain('bogus');
    const badVal = await r.call('shot.update', { shotId, settings: { resolution: '9999p' } });
    expect(badVal).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect(JSON.stringify(badVal)).toContain('resolution');
    expect(rows(r, 'SELECT settings_json FROM shot WHERE id = ?', shotId)[0]).toEqual({ settings_json: '{}' });
    await r.ok('shot.update', { shotId, settings: { resolution: '1080p' } });
    expect(JSON.parse(rows(r, 'SELECT settings_json FROM shot WHERE id = ?', shotId)[0]!['settings_json'] as string)).toEqual({ resolution: '1080p' });
    const cardId = rows(r, 'SELECT id FROM card WHERE shot_id = ?', shotId)[0]!['id'] as string;
    await r.ok('card.generate', { cardId });
    const take = rows(r, 'SELECT model_id, request_json FROM take')[0]!;
    expect(take.model_id).toBe('seedance-2.0');
    expect(JSON.parse(take.request_json as string)).toMatchObject({ modelId: 'seedance-2.0', settings: { resolution: '1080p' } });
  });

  it('shot.updateMany sets every shot of the scene and leaves other scenes alone', async () => {
    const r = await boot();
    const [a, b] = r.scenes as [string, string];
    await ready(r, a);
    await ready(r, b);
    const s1 = await shotIn(r, a);
    const s2 = await shotIn(r, a, 6);
    const other = await shotIn(r, b);
    const before = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    const out = await r.ok<{ shotIds: string[] }>('shot.updateMany', { sceneId: a, modelId: 'seedance-2.0' });
    expect(out.shotIds).toEqual([s1, s2]);
    expect([modelOf(r, s1), modelOf(r, s2), modelOf(r, other)]).toEqual(['seedance-2.0', 'seedance-2.0', null]);
    expect(rows(r, 'SELECT type, entity_id FROM event WHERE seq > ? ORDER BY seq', before).map((e) => [e['type'], e['entity_id']])).toEqual([['shot.upserted', s1], ['shot.upserted', s2]]);
  });

  it('shot.updateMany is all-or-nothing and names the first shot that does not fit', async () => {
    const r = await boot();
    const a = r.scenes[0]!;
    await ready(r, a);
    const s1 = await shotIn(r, a, 6);
    const s2 = await shotIn(r, a, 4);
    const res = await r.call('shot.updateMany', { sceneId: a, modelId: 'minimax-h3-max' });
    expect(res).toMatchObject({ ok: false, error: { code: 'preflight_failed' } });
    expect(JSON.stringify(res)).toContain('SH02');
    expect([modelOf(r, s1), modelOf(r, s2)]).toEqual([null, null]);
    expect(await err(r, 'shot.updateMany', { sceneId: a, modelId: 'seedream-5.5' })).toBe('invalid_request');
    expect(await err(r, 'shot.updateMany', { sceneId: ulid(), modelId: 'seedance-2.0' })).toBe('invalid_request');
  });
});

describe('scene queries (S2-T04e, W22)', () => {
  it('has no sub-canvas scene query in the engine registry or the query map: only scene.detail (S2-T08), scene.edits (S4-T06) scene.fixRoundQuote (V9-T06) and scene.packPreview (V8-T09) remain', () => {
    expect([...discoverQueries().keys()].filter((t) => t.startsWith('scene.')).sort()).toEqual(['scene.detail', 'scene.edits', 'scene.fixRoundQuote', 'scene.packPreview']);
    expect(Object.keys(querySchemas).filter((t) => t.startsWith('scene.')).sort()).toEqual(['scene.detail', 'scene.edits', 'scene.fixRoundQuote', 'scene.packPreview']);
    expect(discoverQueries().has('project.snapshot')).toBe(true);
  });
});

describe('shot.setCuts (V7-T02, SG-02)', () => {
  const cut = (ord: number, startSec: number, endSec: number, action = `act${ord}`) => ({ ord, startSec, endSec, framing: null, angle: null, move: null, action, dialogue: null, refs: [] });
  async function setup(r: Rig, durationSec = 4): Promise<string> {
    await r.ok('scene.approve', { sceneId: r.scenes[0] });
    await r.ok('scene.generateVideos', { sceneId: r.scenes[0] });
    return (await r.ok<{ shotId: string }>('shot.create', { sceneId: r.scenes[0], prompt: 'A', durationSec })).shotId;
  }
  const shotRow = (r: Rig, id: string) => rows(r, 'SELECT duration_sec, spec_json FROM shot WHERE id = ?', id)[0]!;
  const stored = (r: Rig, id: string) => rows(r, 'SELECT ord, start_sec, end_sec, action FROM shot_cut WHERE shot_id = ? ORDER BY ord', id);

  it('stores three cuts, sets duration 5 and leaves the spec alone', async () => {
    const r = await boot();
    const id = await setup(r);
    const specBefore = shotRow(r, id)['spec_json'];
    const jobs = rows(r, 'SELECT COUNT(*) AS n FROM job')[0]!['n'];
    const out = await r.ok('shot.setCuts', { shotId: id, cuts: [cut(1, 0, 1), cut(2, 1, 3), cut(3, 3, 5)] });
    expect(out).toEqual({ shotId: id, durationSec: 5 });
    expect(stored(r, id)).toHaveLength(3);
    expect(shotRow(r, id)).toEqual({ duration_sec: 5, spec_json: specBefore });
    expect(rows(r, 'SELECT COUNT(*) AS n FROM job')[0]!['n']).toBe(jobs);
    expect(rows(r, 'SELECT COUNT(*) AS n FROM attempt')[0]!['n']).toBe(0);
    expect(await r.query('shot.cuts', { shotId: id })).toMatchObject({ cuts: [{ ord: 1 }, { ord: 2 }, { ord: 3 }] });
  });

  it('a one-cut result writes the per-cut fields and duration to the spec', async () => {
    const r = await boot();
    const id = await setup(r);
    await r.ok('shot.setCuts', { shotId: id, cuts: [{ ...cut(1, 0, 6, 'wide run'), framing: 'LS', angle: 'low', move: 'pan' }] });
    expect(JSON.parse(shotRow(r, id)['spec_json'] as string)).toMatchObject({ subjectAction: 'wide run', shotSize: 'LS', cameraAngle: 'low', cameraMovement: 'pan', durationSec: 6 });
    expect(shotRow(r, id)['duration_sec']).toBe(6);
  });

  it('refuses a gap with nothing written, and a duration the model does not allow', async () => {
    const r = await boot();
    const id = await setup(r);
    const before = JSON.stringify([stored(r, id), shotRow(r, id)]);
    const res = await r.call('shot.setCuts', { shotId: id, cuts: [cut(1, 0, 2), cut(2, 3, 5)] });
    expect(res.ok).toBe(false);
    if (!res.ok) expect([res.error.code, res.error.message.startsWith('cuts_tiling:')]).toEqual(['invalid_request', true]);
    expect(await err(r, 'shot.setCuts', { shotId: id, cuts: [cut(1, 0, 31)] })).toBe('preflight_failed');
    expect(await err(r, 'shot.setCuts', { shotId: ulid(), cuts: [cut(1, 0, 5)] })).toBe('invalid_request');
    expect(JSON.stringify([stored(r, id), shotRow(r, id)])).toBe(before);
  });

  it('undo restores the old cuts and duration, redo re-applies', async () => {
    const r = await boot();
    const id = await setup(r);
    await r.ok('shot.setCuts', { shotId: id, cuts: [cut(1, 0, 2), cut(2, 2, 5)] });
    await r.ok('undo', { projectId: r.projectId });
    expect(shotRow(r, id)['duration_sec']).toBe(4);
    expect(stored(r, id)).toEqual([{ ord: 1, start_sec: 0, end_sec: 4, action: 'A' }]);
    await r.ok('redo', { projectId: r.projectId });
    expect(shotRow(r, id)['duration_sec']).toBe(5);
    expect(stored(r, id)).toHaveLength(2);
  });

  it('a shot with results goes needs_review', async () => {
    const r = await boot();
    const id = await setup(r);
    r.open.db.sqlite.prepare("INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES (?, ?, 'shot', ?, 'shot', 'confirmed', 1) ON CONFLICT (project_id, subject_type, subject_id, stage) DO UPDATE SET status = 'confirmed'").run(ulid(), r.projectId, id);
    await r.ok('shot.setCuts', { shotId: id, cuts: [cut(1, 0, 2), cut(2, 2, 5)] });
    expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'shot'", id)[0]!['status']).toBe('needs_review');
  });

  it('a one-cut shot without rows reads its spec cut through shot.cuts', async () => {
    const r = await boot();
    const id = await setup(r);
    expect(await r.query('shot.cuts', { shotId: id })).toMatchObject({ cuts: [{ ord: 1, startSec: 0, endSec: 4, action: 'A' }] });
  });
});
