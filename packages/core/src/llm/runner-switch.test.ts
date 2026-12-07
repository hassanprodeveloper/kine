// FB3-T03: a film moved to a `replay` backend keeps its history: pack plus a bounded transcript, a `brain.switch` divider (spec 18 §5).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { openAppDb, type AppDb } from '../app/db';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { createFakeBackend, type FakeBackend } from './backends/fake';
import { writeBrain } from './brain/film-brain';
import { DEFAULT_BACKEND_ID } from './registry';
import { TRANSCRIPT_HEADING } from './brain/transcript';
import { createStepRunner, type StepRunner } from './runner';
import type { AnyStep } from './steps/define';
import { buildStepRegistry, discoverSteps } from './steps/registry';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const OutSchema = z.object({ n: z.number() });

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
  dir = mkdtempSync(join(tmpdir(), 'kine-switch-'));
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
const mk = (id: string): AnyStep =>
  ({ ...base, id, scope: 'film', session: 'film', input: z.any(), output: OutSchema, instructions: `INSTR ${id}`, buildContext: () => ({ user: `BODY ${id}` }), requires: {}, postValidate: undefined, onSuccess: undefined }) as unknown as AnyStep;

function rig(opts: { maxInputTokens?: number; warm?: boolean; sessionContext?: 'session' | 'replay' } = {}) {
  const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
  const session: FakeBackend = createFakeBackend({ id: DEFAULT_BACKEND_ID, capabilities: { contextMode: opts.sessionContext ?? 'session' }, script: [] });
  const fake: FakeBackend = createFakeBackend({ capabilities: { maxInputTokens: opts.maxInputTokens ?? 50_000 }, script: [] });
  const out = (v: number) => ({ kind: 'ok' as const, output: { n: v } });
  for (let i = 1; i <= 8; i++) {
    session.push(out(i));
    fake.push(out(i + 10));
  }
  const runner: StepRunner = createStepRunner({
    backend: (id?: string) => (id === 'fake' ? fake : session),
    steps: buildStepRegistry({ './0.ts': { step: mk('test.a') }, './1.ts': { step: mk('test.b') }, './2.ts': { step: mk('test.c') } }),
    clock: { now: () => now },
    timers,
    warmMode: () => opts.warm ?? true,
    tokenCap: () => null,
    newSessionId: () => `native-${++n}`,
  } as never);
  const setBackend = (b: string): void => p.tx((tx) => writeBrain(tx, { backend: b, model: 'm1', effort: 'medium' }));
  const node = (): string => p.tx((tx) => ensureNode(tx, { now, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: `k${++nodes}`, x: 0, y: 0 }).nodeId);
  const run = (stepId: string) => runner.runStep({ project: p }, { stepId, nodeId: node(), input: {} });
  return { p, session, fake, setBackend, run };
}

const turns = (p: OpenProject, step: string): Record<string, unknown>[] =>
  (p.db.sqlite.prepare('SELECT content_rel_path AS r FROM brain_turn WHERE step = ? ORDER BY rowid').all(step) as { r: string }[]).map((x) => JSON.parse(readFileSync(join(p.root, x.r), 'utf8')) as Record<string, unknown>);
const sessionRows = (p: OpenProject): unknown[] => p.db.sqlite.prepare('SELECT id, native_id, state FROM brain_session ORDER BY created_at, rowid').all();

describe('provider switch to a replay backend (FB3-T03)', () => {
  it('first fake turn gets pack + transcript + one brain.switch; the second gets neither', async () => {
    const r = rig();
    r.setBackend(DEFAULT_BACKEND_ID);
    await r.run('test.a');
    await r.run('test.b');
    const before = sessionRows(r.p);
    expect(before).toHaveLength(1);
    r.setBackend('fake');
    expect(await r.run('test.c')).toMatchObject({ ok: true });
    const req = r.fake.calls[0]!.req!;
    expect(req.user).toContain(TRANSCRIPT_HEADING);
    expect(req.user).toContain('## test.a\n{"n":1}');
    expect(req.user).toContain('## test.b\n{"n":2}');
    expect(req.user.indexOf('## test.b')).toBeLessThan(req.user.indexOf('## test.a'));
    expect(req.user.endsWith('BODY test.c')).toBe(true);
    const transcript = req.user.slice(req.user.indexOf(TRANSCRIPT_HEADING), req.user.lastIndexOf('\n\nBODY'));
    expect(Buffer.byteLength(transcript)).toBeLessThanOrEqual(50_000 - Buffer.byteLength(req.system) - Buffer.byteLength(req.user.slice(0, req.user.indexOf(TRANSCRIPT_HEADING)) + 'BODY test.c'));
    expect(turns(r.p, 'brain.switch')).toEqual([{ from: DEFAULT_BACKEND_ID, to: 'fake' }]);
    expect(r.p.db.sqlite.prepare("SELECT context_mode AS m FROM llm_run WHERE backend = 'fake'").get()).toEqual({ m: 'replay' });

    await r.run('test.a');
    const second = r.fake.calls[1]!.req!;
    expect(second.user).not.toContain(TRANSCRIPT_HEADING);
    expect(turns(r.p, 'brain.switch')).toHaveLength(1);
    expect(sessionRows(r.p)).toEqual(before);

    // Switching back: a new session, reason "provider changed", the summary names a step run on fake.
    r.setBackend(DEFAULT_BACKEND_ID);
    await r.run('test.b');
    const rebuilds = turns(r.p, 'brain.rebuild');
    const last = rebuilds[rebuilds.length - 1] as { reason: string; summary: string };
    expect(last.reason).toBe('provider changed');
    expect(last.summary).toContain('test.a: {"n":12}');
    expect(sessionRows(r.p)).toHaveLength(2);
  });

  it('omits the transcript when the budget is 0', async () => {
    const r = rig({ maxInputTokens: 10 });
    r.setBackend(DEFAULT_BACKEND_ID);
    await r.run('test.a');
    r.setBackend('fake');
    await r.run('test.b');
    expect(r.fake.calls[0]!.req!.user).not.toContain(TRANSCRIPT_HEADING);
    expect(turns(r.p, 'brain.switch')).toHaveLength(1);
  });

  it('a session-declared backend with warm mode off gets no transcript and no switch', async () => {
    const r = rig({ warm: false });
    r.setBackend(DEFAULT_BACKEND_ID);
    await r.run('test.a');
    await r.run('test.b');
    expect(r.session.calls[1]!.req!.user).not.toContain(TRANSCRIPT_HEADING);
    expect(turns(r.p, 'brain.switch')).toHaveLength(0);
  });
});
