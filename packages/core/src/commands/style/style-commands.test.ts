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
import { writeGuide } from '../../film/guide';
import { createFakeBackend, type FakeBackend } from '../../llm/backends/fake';
import { createStepRunner } from '../../llm/runner';
import { discoverSteps } from '../../llm/steps/registry';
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
  backend: FakeBackend;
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
  const backend = createFakeBackend({ script: [] });
  const runnerModule = defineModule({
    id: 'llm-runner',
    dependsOn: ['project'],
    init(ctx) {
      const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
      runner.attach(ctx.get('projects'));
      ctx.provide('llmRunner', runner);
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe, runnerModule],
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
    backend,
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
    for (const t of ['style.update', 'scene.styleOverride', 'style.lock', 'style.setPolicy', 'style.derive']) {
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

describe('style.lock and style.candidates (SL-06)', () => {
  const axes = { lens: '35mm', light: 'dusk', palette: 'teal', filmLook: '16mm', texture: 'grain', pace: 'slow' };
  const asset = (r: Rig, id: string, kind = 'image', state = 'ready', createdAt = 1) =>
    r.open.db.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,width,height,created_at) VALUES (?,?,'sheet',?,?,'generated',64,48,?)").run(id, kind, `${id}.bin`, state, createdAt);
  const shotStage = (r: Rig, status: string) => {
    const sid = ulid();
    const scene = addScene(r);
    r.open.db.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,'A','sh',4,'{}')").run(sid, scene);
    const pid = (rows(r, 'SELECT id FROM project')[0]!['id']) as string;
    r.open.db.sqlite.prepare("INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES (?,?,'shot',?,'shot',?,1)").run(ulid(), pid, sid, status);
    return sid;
  };
  const stageStatus = (r: Rig, sid: string) => rows(r, 'SELECT status FROM stage_record WHERE subject_id = ?', sid)[0]!['status'];
  const lockJson = (r: Rig) => JSON.parse(rows(r, 'SELECT style_lock_json AS l FROM project')[0]!['l'] as string);
  const counts = (r: Rig) => ['job', 'attempt', 'llm_run', 'take'].map((t) => rows(r, `SELECT COUNT(*) AS n FROM ${t}`)[0]!['n']);

  it('first lock is version 1 and invalidates nothing; relock with a changed axis is version 2 and marks shots', async () => {
    const r = await boot();
    asset(r, 'img1');
    const sid = shotStage(r, 'confirmed');
    const before = counts(r);
    expect(await r.ok('style.lock', { imageAssetId: 'img1', axes })).toEqual({ version: 1, invalidatedCount: 0 });
    expect(stageStatus(r, sid)).toBe('confirmed');
    expect(lockJson(r)).toMatchObject({ version: 1, imageAssetId: 'img1', axes, lockedAt: 5000 });
    expect(await r.ok('style.lock', { imageAssetId: 'img1', axes: { ...axes, pace: ' fast ' } })).toEqual({ version: 2, invalidatedCount: 1 });
    expect(lockJson(r).axes.pace).toBe('fast');
    expect(stageStatus(r, sid)).toBe('needs_review');
    expect(counts(r)).toEqual(before);
    expect(events(r, 'project.updated').at(-1)).toMatchObject({ styleLock: { version: 2 } });
    const prefs = await r.query<{ styleLock: { version: number } }>('project.preferences', {});
    expect(prefs.styleLock.version).toBe(2);
  });

  it('an identical relock writes nothing and emits nothing', async () => {
    const r = await boot();
    asset(r, 'img1');
    await r.ok('style.lock', { imageAssetId: 'img1', axes });
    const n = rows(r, 'SELECT COUNT(*) AS n FROM event')[0]!['n'];
    expect(await r.ok('style.lock', { imageAssetId: 'img1', axes })).toEqual({ version: 1, invalidatedCount: 0 });
    expect(rows(r, 'SELECT COUNT(*) AS n FROM event')[0]!['n']).toBe(n);
  });

  it('refuses a video, a non-ready or missing asset and a bad axis with nothing written', async () => {
    const r = await boot();
    asset(r, 'vid', 'video');
    asset(r, 'pend', 'image', 'pending');
    for (const id of ['vid', 'pend', 'nope']) {
      const res = await r.call('style.lock', { imageAssetId: id, axes });
      expect(code(res)).toBe('invalid_request');
      if (!res.ok) expect(res.error.message).toBe('Choose a finished image for the style lock.');
    }
    asset(r, 'img1');
    expect(code(await r.call('style.lock', { imageAssetId: 'img1', axes: { ...axes, lens: '' } }))).not.toBe('ok');
    expect(code(await r.call('style.lock', { imageAssetId: 'img1', axes: { ...axes, lens: 'x'.repeat(121) } }))).not.toBe('ok');
    expect(rows(r, 'SELECT style_lock_json AS l FROM project')[0]!['l']).toBeNull();
  });

  it('style.candidates lists ready images newest first, no videos, at most 24', async () => {
    const r = await boot();
    asset(r, 'vid', 'video', 'ready', 100);
    asset(r, 'pend', 'image', 'pending', 100);
    for (let i = 0; i < 26; i++) asset(r, `i${String(i).padStart(2, '0')}`, 'image', 'ready', i + 1);
    const out = await r.query<{ assets: { id: string; createdAt: number; width: number; height: number }[] }>('style.candidates', {});
    expect(out.assets).toHaveLength(24);
    expect(out.assets[0]).toEqual({ id: 'i25', createdAt: 26, width: 64, height: 48 });
    expect(out.assets.map((a) => a.id)).not.toContain('vid');
    expect(out.assets.map((a) => a.id)).not.toContain('pend');
  });
});

describe('style.setPolicy (SL-07)', () => {
  const policy = (r: Rig) => JSON.parse(rows(r, 'SELECT style_policy_json AS p FROM project')[0]!['p'] as string);
  it('merges flags, stores them, emits and shows in project.preferences', async () => {
    const r = await boot();
    expect((await r.query<{ stylePolicy: unknown }>('project.preferences', {})).stylePolicy).toEqual({ inAssetImages: true, inVideoPrompts: true });
    expect(await r.ok('style.setPolicy', { inVideoPrompts: false })).toEqual({ stylePolicy: { inAssetImages: true, inVideoPrompts: false } });
    expect(policy(r)).toEqual({ inAssetImages: true, inVideoPrompts: false });
    expect(events(r, 'project.updated').at(-1)).toMatchObject({ stylePolicy: { inAssetImages: true, inVideoPrompts: false } });
    expect((await r.query<{ stylePolicy: unknown }>('project.preferences', {})).stylePolicy).toEqual({ inAssetImages: true, inVideoPrompts: false });
    await r.ok('style.setPolicy', { inAssetImages: false });
    expect(policy(r)).toEqual({ inAssetImages: false, inVideoPrompts: false });
  });
  it('refuses an empty payload', async () => {
    const r = await boot();
    expect(code(await r.call('style.setPolicy', {}))).not.toBe('ok');
  });
});

describe('style.derive (SL-08)', () => {
  const asset = (r: Rig, id: string, kind: string, state: string, createdAt: number) =>
    r.open.db.sqlite.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,width,height,created_at) VALUES (?,?,'sheet',?,?,'generated','image/png',64,48,?)").run(id, kind, `${id}.png`, state, createdAt);
  const axes = { lens: '35mm anamorphic', light: 'low sodium streetlight', palette: 'teal and amber', filmLook: 'faded 16mm print', texture: 'heavy grain', pace: 'slow held shots' };
  const counts = (r: Rig) => ({
    project: JSON.stringify(rows(r, 'SELECT * FROM project')),
    events: rows(r, "SELECT seq FROM event WHERE type = 'project.updated'").length,
  });
  it('is safe, needs no approval and spends nothing', async () => {
    const { meta } = await import('./derive');
    expect(meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
  });
  it('refuses neither input, a blank description and a missing or unfinished image before any run', async () => {
    const r = await boot();
    expect(code(await r.call('style.derive', {}))).not.toBe('ok');
    expect(code(await r.call('style.derive', { description: '   ' }))).not.toBe('ok');
    expect(code(await r.call('style.derive', { imageAssetId: 'nope' }))).toBe('invalid_request');
    asset(r, 'pend', 'image', 'pending', 1);
    expect(code(await r.call('style.derive', { imageAssetId: 'pend' }))).toBe('invalid_request');
    expect(r.backend.calls).toHaveLength(0);
    expect(rows(r, 'SELECT id FROM llm_run')).toHaveLength(0);
  });
  it('returns validated axes, logs a run and writes nothing to project', async () => {
    const r = await boot();
    writeGuide(r.open, '# Film guide\n\n## Visual style\n\nBlack-and-white noir.', 'user', 1);
    r.backend.push({ kind: 'ok', output: { axes } } as never);
    const before = counts(r);
    expect(await r.ok('style.derive', { description: 'rainy night street' })).toEqual({ axes });
    expect(counts(r)).toEqual(before);
    expect(rows(r, 'SELECT id FROM llm_run')).toHaveLength(1);
    const req = JSON.stringify(r.backend.calls[0]!.req);
    expect(req).toContain('rainy night street');
    expect(req).toContain('# Film guide');
  });
  it('attaches a ready image to the request', async () => {
    const r = await boot();
    asset(r, 'img1', 'image', 'ready', 1);
    r.backend.push({ kind: 'ok', output: { axes } } as never);
    expect(await r.ok('style.derive', { imageAssetId: 'img1' })).toEqual({ axes });
    expect(r.backend.calls[0]!.req!.attachments).toHaveLength(1);
  });
  it('fails on an output with a missing axis', async () => {
    const r = await boot();
    const five: Record<string, string> = { ...axes }; delete five['pace'];
    r.backend.push({ kind: 'ok', output: { axes: five } } as never);
    expect(code(await r.call('style.derive', { description: 'x' }))).not.toBe('ok');
  });
});
