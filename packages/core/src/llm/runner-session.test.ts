// FB2-T04a: the runner runs `film` steps as turns of the film's one warm session (spec 18 §4.4, §4.5), warm mode open.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { openAppDb, type AppDb } from '../app/db';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import { writeGuide } from '../film/guide';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { createFakeBackend, fakeError, type FakeBackend, type FakeStep } from './backends/fake';
import { LESSONS_HEADING } from './context/film-context';
import { writeBrain } from './brain/film-brain';
import { resetSession } from './brain/session';
import { createStepRunner, type StepRunner } from './runner';
import type { AnyStep } from './steps/define';
import { buildStepRegistry, discoverSteps } from './steps/registry';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const OutSchema = z.object({ n: z.number() });
const ok = (n = 1, extra: Partial<Extract<FakeStep, { kind: 'ok' }>> = {}): FakeStep => ({ kind: 'ok', output: { n }, ...extra });

let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let now: number;
let n: number;
let nodes: number;

beforeEach(() => {
  now = 9_000_000;
  n = 0;
  nodes = 0;
  dir = mkdtempSync(join(tmpdir(), 'kine-session-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => now },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const base = discoverSteps().list().find((s) => s.id === 'take.revise')!;
const mk = (id: string, session: 'film' | 'fresh'): AnyStep =>
  ({ ...base, id, scope: 'film', session, input: z.any(), output: OutSchema, instructions: `INSTR ${id}`, buildContext: () => ({ user: `BODY ${id}` }), requires: {}, postValidate: undefined, onSuccess: undefined }) as unknown as AnyStep;

interface Rig {
  p: OpenProject;
  backend: FakeBackend;
  runner: StepRunner;
  setBrain(model: string): void;
  run(stepId: string, signal?: AbortSignal): ReturnType<StepRunner['runStep']>;
  tokens: { value?: { input: number; output: number; cacheRead: number; cacheWrite: number }; cacheLifetimeMs?: number };
}

function rig(opts: { cap?: number | null; script?: FakeStep[] } = {}): Rig {
  const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
  const backend = createFakeBackend({ capabilities: { contextMode: 'session' }, script: opts.script ?? [] });
  const tokens: Rig['tokens'] = {};
  const run = backend.run.bind(backend);
  backend.run = async (req, ctx) => ({ ...(await run(req, ctx)), ...(tokens.value !== undefined ? { tokens: tokens.value } : {}), ...(tokens.cacheLifetimeMs !== undefined ? { cacheLifetimeMs: tokens.cacheLifetimeMs } : {}) });
  const chunkStep = { ...mk('test.chunk', 'film'), output: z.object({ n: z.number() }) } as AnyStep;
  const runner = createStepRunner({
    backend: () => backend,
    steps: buildStepRegistry({ './0.ts': { step: mk('test.film', 'film') }, './1.ts': { step: mk('test.other', 'film') }, './2.ts': { step: mk('test.fresh', 'fresh') }, './3.ts': { step: chunkStep } }),
    clock: { now: () => now },
    timers,
    warmMode: () => true,
    tokenCap: () => opts.cap ?? null,
    newSessionId: () => `native-${++n}`,
  });
  const setBrain = (model: string): void => p.tx((tx) => writeBrain(tx, { backend: 'fake', model, effort: 'medium' }));
  setBrain('m1');
  const node = (): string => p.tx((tx) => ensureNode(tx, { now, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: `k${++nodes}`, x: 0, y: 0 }).nodeId);
  return { p, backend, runner, setBrain, tokens, run: (stepId, signal) => runner.runStep({ project: p, ...(signal ? { signal } : {}) }, { stepId, nodeId: node(), input: {} }) };
}

const sessions = (p: OpenProject): { native_id: string; state: string; turns: number; est_tokens: number }[] =>
  p.db.sqlite.prepare('SELECT native_id, state, turns, est_tokens FROM brain_session ORDER BY created_at, rowid').all() as never;
const rebuilds = (p: OpenProject): string[] =>
  (p.db.sqlite.prepare("SELECT content_rel_path AS r FROM brain_turn WHERE step = 'brain.rebuild' ORDER BY rowid").all() as { r: string }[]).map((x) => {
    const c = JSON.parse(readFileSync(join(p.root, x.r), 'utf8')) as { reason: string };
    return c.reason;
  });
const events = (p: OpenProject): { state: string; rebuildReason?: string }[] =>
  (p.db.sqlite.prepare("SELECT payload_json AS d FROM event WHERE type = 'brain.updated' ORDER BY seq").all() as { d: string }[]).map((e) => JSON.parse(e.d) as never);

describe('film session in the runner (FB2-T04a)', () => {
  it('two film steps share one session: resume, identical system, no pack in user', async () => {
    const r = rig({ script: [ok(), ok()] });
    expect(await r.run('test.film')).toMatchObject({ ok: true });
    expect(await r.run('test.other')).toMatchObject({ ok: true });
    const [a, b] = r.backend.calls.map((c) => c.req!);
    const native = sessions(r.p)[0]!.native_id;
    expect(sessions(r.p)).toEqual([{ native_id: native, state: 'warm', turns: 2, est_tokens: 0 }]);
    expect(a!.resume).toBeUndefined();
    expect(a!.sessionId).toBe(native);
    expect(b!.resume).toBe(a!.sessionId);
    expect(b!.system).toBe(a!.system);
    expect(b!.user).not.toContain(a!.system);
    expect(b!.user).toContain('# Step: test.other');
    expect(b!.user).toContain('INSTR test.other');
    expect(a!.system).not.toContain('INSTR');
    const runs = r.p.db.sqlite.prepare('SELECT session_id, context_mode FROM llm_run ORDER BY started_at, rowid').all();
    expect(runs).toEqual([{ session_id: native, context_mode: 'session' }, { session_id: native, context_mode: 'session' }]);
    const t = r.p.db.sqlite.prepare("SELECT COUNT(*) AS c FROM brain_turn WHERE session_id IS NULL").get() as { c: number };
    expect(t.c).toBe(0);
    expect(r.p.db.sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(events(r.p)[0]).toEqual(expect.not.objectContaining({ rebuildReason: expect.anything() }));
  });

  it('a new session starts with the journal summary', async () => {
    const r = rig({ script: [ok(7), ok(), ok()] });
    await r.run('test.film');
    expect(r.backend.calls[0]!.req!.user).not.toContain('Earlier decisions');
    writeGuide(r.p, 'new guide', 'user', now);
    await r.run('test.other');
    const u = r.backend.calls[1]!.req!.user;
    expect(u).toContain('# Earlier decisions in this film\n- test.film: {"n":7}');
    expect(u.indexOf('Earlier decisions')).toBeLessThan(u.indexOf('# Step: test.other'));
  });

  it('a guide edit rebuilds: old row reset, brain.rebuild says guide changed, event carries it', async () => {
    const r = rig({ script: [ok(), ok()] });
    await r.run('test.film');
    writeGuide(r.p, 'a changed guide', 'user', now);
    await r.run('test.other');
    expect(sessions(r.p).map((s) => s.state)).toEqual(['reset', 'warm']);
    expect(r.backend.calls[1]!.req!.resume).toBeUndefined();
    expect(rebuilds(r.p)).toEqual(['first step', 'guide changed']);
    expect(events(r.p).filter((e) => e.rebuildReason !== undefined)).toEqual([expect.objectContaining({ state: 'warm', rebuildReason: 'guide changed' })]);
  });

  it('after Reset context the next step rebuilds with "context reset" (row and event)', async () => {
    const r = rig({ script: [ok(), ok()] });
    await r.run('test.film');
    r.p.tx((tx) => resetSession(tx, r.p, now));
    await r.run('test.other');
    expect(rebuilds(r.p)).toEqual(['first step', 'context reset']);
    expect(sessions(r.p).map((s) => s.state)).toEqual(['reset', 'warm']);
    expect(events(r.p).filter((e) => e.rebuildReason !== undefined)).toEqual([expect.objectContaining({ state: 'warm', rebuildReason: 'context reset' })]);
  });

  it('a model change rebuilds with "model changed"', async () => {
    const r = rig({ script: [ok(), ok()] });
    await r.run('test.film');
    r.setBrain('m2');
    await r.run('test.other');
    expect(rebuilds(r.p)).toEqual(['first step', 'model changed']);
  });

  it('film steps never overlap; fresh steps and chunks run while a session turn is held', async () => {
    let release!: () => void;
    const held = new Promise<void>((res) => (release = res));
    const r = rig({ script: [ok(), ok(), ok(), ok(), ok(), ok()] });
    const play = r.backend.run.bind(r.backend);
    r.backend.run = async (req, ctx) => {
      if (req.stepId === 'test.film') await held;
      return play(req, ctx);
    };
    const a = r.run('test.film');
    const b = r.run('test.other');
    const c = r.run('test.fresh');
    const d = r.runner.runChunks({ project: r.p }, { stepId: 'test.chunk', nodeId: (r.p.db.sqlite.prepare('SELECT 1').get(), r.p.tx((tx) => ensureNode(tx, { now, emit: (i) => r.p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'ck', x: 0, y: 0 }).nodeId)), inputs: [{}, {}, {}], merge: (o) => ({ n: o.length }) });
    expect(await c).toMatchObject({ ok: true });
    expect(await d).toMatchObject({ ok: true });
    expect(r.backend.calls.filter((x) => x.req?.stepId === 'test.other')).toHaveLength(0); // second film turn still queued
    release();
    expect(await a).toMatchObject({ ok: true });
    expect(await b).toMatchObject({ ok: true });
    const steps = r.backend.calls.map((x) => x.req!.stepId);
    expect(steps.filter((s) => s === 'test.chunk')).toHaveLength(3);
    expect(r.backend.calls.find((x) => x.req!.stepId === 'test.other')!.req!.resume).toBe(r.p.db.sqlite.prepare('SELECT native_id AS n FROM brain_session').pluck().get());
  });

  it('a cancelled turn marks the session stale and the next step rebuilds with "stopped"', async () => {
    const r = rig({ script: [{ kind: 'hang' }, ok()] });
    const ac = new AbortController();
    const a = r.run('test.film', ac.signal);
    await new Promise((res) => setTimeout(res, 20));
    ac.abort();
    expect(await a).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(sessions(r.p)[0]!.state).toBe('stale');
    expect(events(r.p).at(-1)).toMatchObject({ state: 'stale', rebuildReason: 'stopped' });
    await r.run('test.other');
    expect(rebuilds(r.p)).toEqual(['first step', 'stopped']);
    expect(sessions(r.p).map((s) => s.state)).toEqual(['reset', 'warm']);
  });

  it('a resume rejected with session_missing starts a new session in the same runStep', async () => {
    const r = rig({ script: [ok(), ok()] });
    await r.run('test.film');
    // the CLI lost the session: make the fake forget it
    const run = r.backend.run.bind(r.backend);
    let first = true;
    r.backend.run = (req, ctx) => {
      if (first && req.resume !== undefined) {
        first = false;
        r.backend.calls.push({ method: 'run', req });
        return Promise.reject(Object.assign(new Error('x'), { kine: fakeError('llm_failed', 'gone', { providerCode: 'session_missing', retryable: true }) }));
      }
      return run(req, ctx);
    };
    const mapError = r.backend.mapError.bind(r.backend);
    r.backend.mapError = (e) => ((e as { kine?: never }).kine ?? mapError(e));
    const res = await r.run('test.other');
    expect(res).toMatchObject({ ok: true, attempts: 1 });
    expect(rebuilds(r.p)).toEqual(['first step', 'session not found']);
    expect(sessions(r.p).map((s) => s.state)).toEqual(['reset', 'warm']);
  });

  it('a turn over the token cap rebuilds with "token limit reached"', async () => {
    const r = rig({ cap: 10, script: [ok(), ok()] });
    r.tokens.value = { input: 10, output: 20, cacheRead: 10, cacheWrite: 10 };
    await r.run('test.film');
    expect(sessions(r.p)[0]!.est_tokens).toBe(50);
    await r.run('test.other');
    expect(rebuilds(r.p)).toEqual(['first step', 'token limit reached']);
  });

  it('idle past the cache lifetime with history larger than turn 1 rebuilds', async () => {
    const r = rig({ script: [ok(), ok(), ok()] });
    r.tokens.cacheLifetimeMs = 1000;
    r.tokens.value = { input: 1, output: 1, cacheRead: 0, cacheWrite: 10 };
    await r.run('test.film');
    r.tokens.value = { input: 1, output: 1, cacheRead: 10, cacheWrite: 10 };
    await r.run('test.other'); // within lifetime: resumes
    expect(rebuilds(r.p)).toEqual(['first step']);
    now += 5000;
    await r.run('test.other');
    expect(rebuilds(r.p)).toEqual(['first step', 'idle past cache lifetime']);
  });

  it('system holds only the pack: no step instructions, in any turn', async () => {
    const r = rig({ script: [ok(), ok()] });
    await r.run('test.film');
    await r.run('test.other');
    for (const c of r.backend.calls) expect(c.req!.system).not.toContain('INSTR');
  });

  it('lessons appear in the step message under their heading, never in system', async () => {
    const r = rig({ script: [ok()] });
    r.p.db.sqlite.prepare("INSERT INTO lesson (id, text, status, scope_kind, evidence_count, updated_at) VALUES ('l1','LESSON-TEXT-1','approved','film',1,1)").run();
    const node = r.p.tx((tx) => ensureNode(tx, { now, emit: (i) => r.p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'lk', x: 0, y: 0 }).nodeId);
    const res = await r.runner.runStep({ project: r.p }, { stepId: 'test.film', nodeId: node, input: {}, lessons: { filmId: 'f', subjectIds: [], lookIds: [], modelId: null, cardKind: 'shot' } });
    expect(res).toMatchObject({ ok: true });
    const req = r.backend.calls[0]!.req!;
    expect(req.user).toContain(`${LESSONS_HEADING}\n\n- LESSON-TEXT-1`);
    expect(req.system).not.toContain('LESSON-TEXT-1');
    expect(req.system).not.toContain(LESSONS_HEADING);
  });

  it('a turn reporting another CLI version marks the session stale: next step rebuilds with "CLI updated"', async () => {
    const r = rig({ script: [ok(), ok(), ok()] });
    await r.run('test.film');
    const play = r.backend.run.bind(r.backend);
    r.backend.run = async (req, ctx) => ({ ...(await play(req, ctx)), backendVersion: 'fake-2.0.0' });
    await r.run('test.other');
    expect(sessions(r.p)[0]!.state).toBe('stale');
    await r.run('test.other');
    expect(rebuilds(r.p)).toEqual(['first step', 'CLI updated']);
  });

  it('a second invalid output does not mark the session stale', async () => {
    const r = rig({ script: [{ kind: 'ok', output: { n: 'x' } }, { kind: 'ok', output: { n: 'y' } }] });
    expect(await r.run('test.film')).toMatchObject({ ok: false });
    expect(sessions(r.p)[0]!.state).toBe('warm');
  });
});
