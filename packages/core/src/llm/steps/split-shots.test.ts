// scene.splitShots (S2-T13, W20/W21, A-15): the step, its duration limit sources, the Shots node-first start through
// `scene.generateVideos`, the `shots` starter (`node.retry`), and the close-and-reopen read-back. Nothing reaches a provider (C13).
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope, type ModelManifest } from '@kine/schema';
import { fakeCredentials } from '../../../test/fake-credentials';
import appDbModule from '../../app/app-db.module';
import { createCatalog, type Catalog } from '../../catalog';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import { NodeProcessRunner } from '../../host/node-process';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { manifest as seedance } from '../../providers/byteplus/models/seedance-2-5';
import { createClaudeCliBackend } from '../backends/claude-cli';
import { createFakeBackend, type FakeBackend } from '../backends/fake';
import type { LlmBackend } from '../backend';
import { createStepRunner } from '../runner';
import { outputJsonSchema } from './define';
import { discoverSteps } from './registry';
import { sceneConstantsBlock } from '../../scene/bible';
import { shotDurationLimit, step } from './split-shots';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
const FAKE = fileURLToPath(new URL('../../../../../tooling/fake-claude/claude', import.meta.url));
/** A structural clone of a real video manifest with another id and maximum duration. */
const video = (id: string, max: number | null): ModelManifest => ({
  ...seedance,
  id,
  capabilities: { ...seedance.capabilities, durations: max === null ? null : { min: 1, max, auto: false } },
});

let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-split-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  projects: ProjectService;
  settings: { get(k: 'defaults'): { videoModel: string | null }; set(k: 'defaults', v: unknown): void };
  sceneId: string;
  ok<T>(type: string, payload: unknown): Promise<T>;
  query<T>(type: string, payload: unknown): Promise<T>;
}

async function boot(opts: { backend: () => LlmBackend; catalog?: Catalog; projectDefault?: string }): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  let settings!: Rig['settings'];
  const probe = defineModule({
    id: 'probe',
    dependsOn: ['project'],
    init(c) {
      projects = c.get('projects');
      c.provide('credentials', fakeCredentials() as never);
      settings = c.get('settings') as Rig['settings'];
    },
  });
  const runnerModule = defineModule({
    id: 'llm-runner',
    dependsOn: ['project'],
    init(ctx) {
      const runner = createStepRunner({ backend: opts.backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
      runner.attach(ctx.get('projects'));
      ctx.provide('llmRunner', runner);
    },
  });
  const stub = opts.catalog;
  const catalogStub = defineModule({ id: 'catalog', init: (c) => c.provide('catalog', stub!) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, stub === undefined ? catalogModule : catalogStub, projectModule, probe, runnerModule],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const raw = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 500; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await raw('command', 'project.create', { name: 'Split' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await raw('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  if (opts.projectDefault !== undefined) open.db.sqlite.prepare('UPDATE project SET settings_json = ?').run(JSON.stringify({ defaultVideoModel: opts.projectDefault }));
  // An approved scene, written the way extraction + `scene.approve` leave it.
  const sceneId = ulid();
  open.db.sqlite.prepare("INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at) VALUES (?, 'scenes', 'root', NULL, 'scenes:seed', 'ready', 'none', 600, 0, 1, 1)").run(ulid());
  open.db.sqlite
    .prepare('INSERT INTO scene (id, order_key, folder_name, slugline, summary, est_duration_sec, text, approved_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(sceneId, 'a0', 'S001_reading-room', 'INT. READING ROOM - MORNING', 'A paper crane lands.', 30, 'INT. READING ROOM - MORNING\nA paper crane lands on the table.', 7);
  return {
    projectId: created.id,
    open,
    projects,
    settings,
    sceneId,
    async query<T>(type: string, payload: unknown) {
      const r = await raw('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code}`);
      return r.data as T;
    },
    async ok<T>(type: string, payload: unknown) {
      const r = await raw('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}

const q = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const nodeState = (r: Rig, id: string): string => (q(r, 'SELECT state FROM node WHERE id = ?', id)[0] as { state: string }).state;
async function settled(r: Rig, nodeId: string): Promise<string> {
  for (let i = 0; i < 1000; i++) {
    const s = nodeState(r, nodeId);
    if (s !== 'preparing' && s !== 'working') return s;
    await new Promise((res) => setTimeout(res, 5));
  }
  throw new Error('node never settled');
}
const shotsOut = (...durations: number[]) => ({ shots: durations.map((d, i) => ({ order: i + 1, durationSec: d, prompt: `Shot ${i + 1}`, chainPrev: i > 0 })) });
const cliBackend = (scenario: string): (() => LlmBackend) => () =>
  createClaudeCliBackend({
    runner: new NodeProcessRunner({ killGraceMs: 200 }),
    getOverridePath: () => FAKE,
    tempDir: dir,
    now: () => Date.now(),
    env: { ...process.env, KINE_FAKE_CLAUDE_STATE: join(dir, 'state'), KINE_FAKE_CLAUDE_SCENARIO: scenario },
  });

describe('scene.splitShots step', () => {
  it('is discovered with the 08 §7 settings (no tools, 3 turns, high effort)', () => {
    expect(discoverSteps().get('scene.splitShots')).toMatchObject({ id: 'scene.splitShots', effort: 'high', maxTurns: 3, requires: {} });
  });

  it('JSON Schema carries the step id and is closed', () => {
    const js = outputJsonSchema(step) as { title: string; additionalProperties: boolean; required: string[] };
    expect(js.title).toBe('scene.splitShots');
    expect(js.additionalProperties).toBe(false);
    expect(js.required).toEqual(['shots']);
  });

  it('the context carries the scene and the duration limit', async () => {
    const ctx = await step.buildContext({ sceneId: 's', nodeId: 'n', slugline: 'INT. A', summary: 'Sum.', text: 'Body.', maxDurationSec: 12 }, { projectRoot: '/x' });
    expect(ctx.user).toContain('INT. A');
    expect(ctx.user).toContain('Body.');
    expect(ctx.user).toContain('12 seconds');
  });

  it('the context holds sceneConstantsBlock(bible) verbatim when a bible exists, and is unchanged without one (V6-T11)', async () => {
    const base = { sceneId: 's', nodeId: 'n', slugline: 'INT. A', summary: 'Sum.', text: 'Body.', maxDurationSec: 12 };
    const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [{ subjectId: null, name: 'Ana' }], carriesOver: ['Coat'] };
    const without = await step.buildContext(base, { projectRoot: '/x' });
    expect((await step.buildContext({ ...base, constants: null }, { projectRoot: '/x' })).user).toBe(without.user);
    const withBible = await step.buildContext({ ...base, constants: sceneConstantsBlock(bible) }, { projectRoot: '/x' });
    expect(withBible.user).toContain(sceneConstantsBlock(bible));
    expect(without.user).not.toContain('Scene constants:');
  });

  it('a shot longer than the limit is a validation issue; a shot within it is not', () => {
    const input = { sceneId: 's', nodeId: 'n', slugline: null, summary: null, text: null, maxDurationSec: 6 };
    expect(step.postValidate?.(shotsOut(4, 6), input)).toEqual([]);
    expect(step.postValidate?.(shotsOut(4, 7), input)).toHaveLength(1);
    expect(step.postValidate?.(shotsOut(99), { ...input, maxDurationSec: null })).toEqual([]);
  });
});

describe('shotDurationLimit (A-15)', () => {
  const catalog = createCatalog({ './a': { manifest: video('v-a', 8) }, './b': { manifest: video('v-b', 15) }, './c': { manifest: video('v-c', 30) }, './n': { manifest: video('v-null', null) } });
  it('project default video model wins', () => expect(shotDurationLimit(catalog, 'v-b', 'v-c')).toBe(15));
  it('else the app default video model', () => expect(shotDurationLimit(catalog, null, 'v-c')).toBe(30));
  it('else the smallest max over all video manifests', () => expect(shotDurationLimit(catalog, null, null)).toBe(8));
  it('an unknown or unbounded default falls through to the next source', () => {
    expect(shotDurationLimit(catalog, 'nope', 'v-c')).toBe(30);
    expect(shotDurationLimit(catalog, 'v-null', null)).toBe(8);
  });
  it('is null when no video manifest bounds the duration', () => expect(shotDurationLimit(createCatalog({}), null, null)).toBeNull());
});

describe('scene.generateVideos -> split (FakeBackend)', () => {
  it('node-first: the Shots node is persisted `preparing` before the run starts, then `working`, then `ready`', async () => {
    let release!: () => void;
    const wait = new Promise<void>((res) => (release = res));
    const backend: FakeBackend = createFakeBackend({ script: [{ kind: 'ok', output: shotsOut(4, 5), wait }] });
    const r = await boot({ backend: () => backend });
    const log: string[] = [];
    r.open.events.on('node.upserted', (e) => void log.push(`node:${String(e.data.state)}`));
    r.open.events.on('llm.run.updated', (e) => void log.push(`run:${String(e.data.status)}`));
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    expect(log[0]).toBe('node:preparing');
    for (let i = 0; i < 100 && backend.calls.length === 0; i++) await new Promise((res) => setTimeout(res, 5));
    expect(nodeState(r, shotsNodeId)).toBe('working'); // the backend call is held: the node row was persisted before it
    expect(log.indexOf('node:working')).toBeLessThan(log.indexOf('run:running'));
    release();
    expect(await settled(r, shotsNodeId)).toBe('ready');
    expect(q(r, 'SELECT duration_sec FROM shot ORDER BY order_key').map((s) => s['duration_sec'])).toEqual([4, 5]);
    expect(q(r, 'SELECT folder_name FROM shot ORDER BY order_key').map((s) => s['folder_name'])).toEqual(['SH01', 'SH02']);
    expect(q(r, "SELECT kind, node_id FROM card WHERE kind = 'shot_video'")).toEqual([
      { kind: 'shot_video', node_id: shotsNodeId },
      { kind: 'shot_video', node_id: shotsNodeId },
    ]);
  });

  it('writes chain_prev from the split (A-7); the first shot is never chained', async () => {
    const out = { shots: [{ order: 1, durationSec: 4, prompt: 'a', chainPrev: true }, { order: 2, durationSec: 4, prompt: 'b', chainPrev: true }, { order: 3, durationSec: 4, prompt: 'c', chainPrev: false }] };
    const r = await boot({ backend: () => createFakeBackend({ script: [{ kind: 'ok', output: out }] }) });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    expect(await settled(r, shotsNodeId)).toBe('ready');
    expect(q(r, 'SELECT chain_prev FROM shot ORDER BY order_key').map((x) => x['chain_prev'])).toEqual([0, 1, 0]);
  });

  it('each split shot gets one cut equal to its spec (V7-T13)', async () => {
    const out = { shots: [{ order: 1, durationSec: 4, prompt: 'a', chainPrev: false }, { order: 2, durationSec: 5, prompt: 'b', chainPrev: false }] };
    const r = await boot({ backend: () => createFakeBackend({ script: [{ kind: 'ok', output: out }] }) });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    await settled(r, shotsNodeId);
    expect(q(r, 'SELECT c.ord, c.start_sec, c.end_sec, c.action, c.framing FROM shot_cut c JOIN shot s ON s.id = c.shot_id ORDER BY s.order_key')).toEqual([
      { ord: 1, start_sec: 0, end_sec: 4, action: 'a', framing: null }, { ord: 1, start_sec: 0, end_sec: 5, action: 'b', framing: null },
    ]);
  });

  it('writes each split shot as a `draft` shot stage (V2-T12)', async () => {
    const out = { shots: [{ order: 1, durationSec: 4, prompt: 'a', chainPrev: false }, { order: 2, durationSec: 4, prompt: 'b', chainPrev: false }] };
    const r = await boot({ backend: () => createFakeBackend({ script: [{ kind: 'ok', output: out }] }) });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    await settled(r, shotsNodeId);
    expect(q(r, "SELECT s.id AS i, z.status AS st FROM shot s JOIN stage_record z ON z.subject_id = s.id AND z.stage = 'shot'")).toHaveLength(2);
    expect(q(r, "SELECT DISTINCT status FROM stage_record WHERE subject_type = 'shot'")).toEqual([{ status: 'draft' }]);
  });

  it('each new shot gets the scene looks used as shot_look rows (S4-T07, W2)', async () => {
    const r = await boot({ backend: () => createFakeBackend({ script: [{ kind: 'ok', output: shotsOut(4, 5) }] }) });
    const db = r.open.db.sqlite;
    db.exec('PRAGMA foreign_keys = OFF'); // the sheet asset id is not a real asset
    db.prepare("INSERT INTO node (id, type, canvas, idem_key, state, approval, created_at, updated_at) VALUES ('sheet1','sheet','root','sheet:sheet1','ready','none',1,1)").run();
    db.prepare("INSERT INTO subject (id, kind, name, slug, fields_json, node_id) VALUES ('ali','character','Ali','ali','{}','sheet1')").run();
    db.prepare("INSERT INTO look (id, subject_id, name, slug, locked_sheet_asset_id) VALUES ('ali-1','ali','Jacket','jacket','as1')").run();
    db.prepare('INSERT INTO scene_subject (scene_id, subject_id) VALUES (?, ?)').run(r.sceneId, 'ali');
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    expect(await settled(r, shotsNodeId)).toBe('ready');
    const shots = q(r, 'SELECT id FROM shot ORDER BY order_key').map((s) => s['id']);
    expect(q(r, 'SELECT shot_id, subject_id, look_id FROM shot_look ORDER BY shot_id')).toEqual(
      shots.sort().map((id) => ({ shot_id: id, subject_id: 'ali', look_id: 'ali-1' })),
    );
  });
  it('a repeat call answers created: false and starts no second run', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: shotsOut(4) }] });
    const r = await boot({ backend: () => backend });
    const a = await r.ok<{ shotsNodeId: string; created: boolean }>('scene.generateVideos', { sceneId: r.sceneId });
    await settled(r, a.shotsNodeId);
    expect(await r.ok('scene.generateVideos', { sceneId: r.sceneId })).toEqual({ shotsNodeId: a.shotsNodeId, created: false });
    expect(backend.calls).toHaveLength(1);
    expect(q(r, 'SELECT id FROM shot')).toHaveLength(1);
  });

  it.each([
    ['project default', { projectDefault: 'v-a', app: 'v-c' }, 8],
    ['app default', { app: 'v-b' }, 15],
    ['none: the first usable video manifest', {}, 8],
  ] as const)('the limit reaches the step input (%s)', async (_n, src, limit) => {
    const catalog = createCatalog({ './a': { manifest: video('v-a', 8) }, './b': { manifest: video('v-b', 15) }, './c': { manifest: video('v-c', 30) } });
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: shotsOut(4) }] });
    const r = await boot({ backend: () => backend, catalog, ...('projectDefault' in src ? { projectDefault: src.projectDefault } : {}) });
    if ('app' in src) r.settings.set('defaults', { ...r.settings.get('defaults'), videoModel: src.app });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    await settled(r, shotsNodeId);
    expect(backend.calls[0]?.req?.user).toContain(`${limit} seconds`);
  });

  it('a too long shot fails the node (first try and the retry), keeps no shot, and node.retry runs it again', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: shotsOut(31) }, { kind: 'ok', output: shotsOut(31) }, { kind: 'ok', output: shotsOut(4) }] });
    const r = await boot({ backend: () => backend });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    expect(await settled(r, shotsNodeId)).toBe('failed');
    expect(q(r, 'SELECT id FROM shot')).toEqual([]);
    expect(q(r, 'SELECT id FROM card')).toEqual([]);
    await r.ok('node.retry', { id: shotsNodeId });
    expect(await settled(r, shotsNodeId)).toBe('ready');
    expect(q(r, 'SELECT duration_sec FROM shot')).toEqual([{ duration_sec: 4 }]);
  });

  it('submits nothing to a provider: no job, attempt or take rows (C13)', async () => {
    const backend = createFakeBackend({ script: [{ kind: 'ok', output: shotsOut(4) }] });
    const r = await boot({ backend: () => backend });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    await settled(r, shotsNodeId);
    for (const t of ['job', 'attempt', 'take']) expect(q(r, `SELECT COUNT(*) AS c FROM ${t}`)[0]).toEqual({ c: 0 });
    expect(q(r, 'SELECT step FROM llm_run')).toEqual([{ step: 'scene.splitShots' }]);
  });
});

describe('scene.generateVideos -> split (claude-cli against fake claude)', () => {
  it.each(['ok', 'extract-5'])('scenario %s: one shot, read back after the project is closed and reopened', async (scenario) => {
    mkdirSync(join(dir, 'state'), { recursive: true });
    const r = await boot({ backend: cliBackend(scenario) });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    expect(await settled(r, shotsNodeId)).toBe('ready');
    r.projects.close(r.projectId);
    r.projects.open(r.projectId);
    const snap = await r.query<{
      shots: { prompt_override: string | null; spec: { subjectAction: string }; duration_sec: number; scene_id: string }[];
      cards: { node_id: string; kind: string; take_count: number; selected_take_id: string | null }[];
    }>('project.snapshot', {});
    expect(snap.shots).toHaveLength(1);
    expect(snap.shots[0]).toMatchObject({ prompt_override: null, duration_sec: 4, scene_id: r.sceneId });
    expect(snap.cards.filter((c) => c.kind === 'shot_video')).toEqual([expect.objectContaining({ node_id: shotsNodeId, take_count: 0, selected_take_id: null })]);
    const rows = r.projects.current(r.projectId)!.db.sqlite.prepare('SELECT prompt_override AS p, duration_sec AS d, spec_json AS s FROM shot').all() as { p: string | null; d: number; s: string }[];
    expect(rows.map((x) => [x.p, x.d, (JSON.parse(x.s) as { subjectAction: string }).subjectAction])).toEqual([[null, 4, 'A paper crane lands on the table.']]);
  });

  it('invalid scenario: the node is `failed` with a message and no shot', async () => {
    mkdirSync(join(dir, 'state'), { recursive: true });
    const r = await boot({ backend: cliBackend('invalid') });
    const { shotsNodeId } = await r.ok<{ shotsNodeId: string }>('scene.generateVideos', { sceneId: r.sceneId });
    expect(await settled(r, shotsNodeId)).toBe('failed');
    const reason = JSON.parse(q(r, 'SELECT state_reason_json AS j FROM node WHERE id = ?', shotsNodeId)[0]!['j'] as string) as { message: string };
    expect(reason.message.length).toBeGreaterThan(0);
    expect(q(r, 'SELECT id FROM shot')).toEqual([]);
  });
});
