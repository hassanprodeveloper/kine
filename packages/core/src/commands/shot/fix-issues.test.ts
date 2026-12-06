// shot.fixIssues (DL-131 (2)): fake backend; the patch is merged over spec_json in one undoable write.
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
import { createFakeBackend } from '../../llm/backends/fake';
import { createStepRunner } from '../../llm/runner';
import { discoverSteps } from '../../llm/steps/registry';
import { fakeCredentials } from '../../../test/fake-credentials';
import { minimalShotSpec } from './create';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

const SC = '01JZZZZZZZZZZZZZZZZZZZZZ01';
const A = '01JZZZZZZZZZZZZZZZZZZZZZ11';
const B = '01JZZZZZZZZZZZZZZZZZZZZZ12';
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-fix-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

const base = { ...minimalShotSpec('Ana waits.', 4), shotSize: 'MS' as const, lighting: 'dusk', mood: 'cool' };
const specJson = JSON.stringify(base);

async function boot(script: NonNullable<NonNullable<Parameters<typeof createFakeBackend>[0]>['script']>) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script });
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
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
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 500; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'R' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const sql = open.db.sqlite;
  sql.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:${SC}','shots:${SC}','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name,summary) VALUES ('${SC}','a','S01_roof','Ana waits.');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1');
  `);
  const addShot = (id: string, over: string | null) =>
    sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?)').run(id, SC, id === A ? 'a' : 'b', id === A ? 'SH01' : 'SH02', 4, '{}', specJson, over);
  addShot(A, null);
  addShot(B, 'Ana on the roof.');
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    call: (t: string, p: unknown) => call(t, p, stream),
    sql,
    backend,
    open,
    spec: (id: string) => (sql.prepare('SELECT spec_json AS s FROM shot WHERE id = ?').get(id) as { s: string }).s,
    override: (id: string) => (sql.prepare('SELECT prompt_override AS p FROM shot WHERE id = ?').get(id) as { p: string | null }).p,
    cuts: (id: string) => sql.prepare('SELECT ord, action, framing, angle, move, refs_json FROM shot_cut WHERE shot_id = ? ORDER BY ord').all(id),
    addCuts: (id: string, n: number) => {
      for (let o = 1; o <= n; o++) sql.prepare('INSERT INTO shot_cut (id, shot_id, ord, start_sec, end_sec, action, framing, refs_json) VALUES (?,?,?,?,?,?,?,?)').run(`c${id}${o}`, id, o, (o - 1) * (4 / n), o * (4 / n), o === 1 && n === 1 ? 'Ana waits.' : `cut ${o}`, o === 1 && n === 1 ? 'MS' : null, '[]');
    },
  };
}
const issue = { source: 'lint', code: 'vague', message: '"cool" is vague.', field: 'mood' };
const ok = (r: Result) => (r as Extract<Result, { ok: true }>).data;

describe('shot.fixIssues', () => {
  it('is registered on the project stream (the registry checks its meta)', () => {
    expect(discoverCommands().get('shot.fixIssues')?.stream).toBe('project');
  });

  it('(a) changes only the named field and leaves the others byte-equal', async () => {
    const r = await boot([{ kind: 'ok', output: { spec: { mood: 'tense, low key' }, unresolved: [] } }]);
    const res = await r.call('shot.fixIssues', { shotId: A, issues: [issue] });
    expect(ok(res)).toEqual({ shotId: A, changedFields: ['mood'], unresolved: [], overrideProposal: null });
    const after = JSON.parse(r.spec(A)) as Record<string, unknown>;
    expect(after.mood).toBe('tense, low key');
    expect(JSON.stringify({ ...after, mood: 'cool' })).toBe(specJson);
    expect(r.backend.calls[0]!.req!.user).toContain('Fields you may change: mood');
  });

  it.each([['durationSec', 9], ['references', []]])('(b) %s in the output fails and nothing is written', async (k, v) => {
    const bad = { kind: 'ok' as const, output: { spec: { mood: 'x', [k]: v }, unresolved: [] } };
    const r = await boot([bad, bad, bad, bad]);
    const res = await r.call('shot.fixIssues', { shotId: A, issues: [issue] });
    expect(res.ok).toBe(false);
    expect(r.spec(A)).toBe(specJson);
  });

  it('(c) an unknown dialogue speaker is rejected and nothing is written', async () => {
    const bad = { kind: 'ok' as const, output: { spec: { dialogue: [{ speakerSubjectId: 'zz', line: 'Hi', delivery: null }] }, unresolved: [] } };
    const r = await boot([bad, bad, bad, bad]);
    const res = await r.call('shot.fixIssues', { shotId: A, issues: [{ source: 'check', message: 'The dialogue is off.', field: 'dialogue' }] });
    expect(res.ok).toBe(false);
    expect(r.spec(A)).toBe(specJson);
  });

  it('(d) returns overrideProposal for a shot with an override and never writes it', async () => {
    const r = await boot([{ kind: 'ok', output: { spec: {}, overrideProposal: 'Ana waits on the roof.', unresolved: [{ message: 'x', reason: 'cannot' }] } }]);
    const res = await r.call('shot.fixIssues', { shotId: B, issues: [issue] });
    expect(ok(res)).toEqual({ shotId: B, changedFields: [], unresolved: [{ message: 'x', reason: 'cannot' }], overrideProposal: 'Ana waits on the roof.' });
    expect(r.override(B)).toBe('Ana on the roof.');
    expect(r.spec(B)).toBe(specJson);
  });

  it('(e) undo restores spec_json and cut 1 exactly', async () => {
    const r = await boot([{ kind: 'ok', output: { spec: { shotSize: 'CU', mood: 'tense' }, unresolved: [] } }]);
    r.addCuts(A, 1);
    const cutsBefore = r.cuts(A);
    await r.call('shot.fixIssues', { shotId: A, issues: [{ source: 'check', message: 'The shot size and mood do not fit.' }] });
    expect(r.cuts(A)).toEqual([expect.objectContaining({ framing: 'CU' })]);
    expect(JSON.parse(r.spec(A))).toMatchObject({ shotSize: 'CU', mood: 'tense' });
    expect(await r.call('undo', { projectId: r.projectId })).toMatchObject({ ok: true });
    expect(JSON.parse(r.spec(A))).toEqual(JSON.parse(specJson));
    expect(r.cuts(A)).toEqual(cutsBefore);
  });

  it('(f) a multi-cut shot gets the spec only; the cuts stay', async () => {
    const r = await boot([{ kind: 'ok', output: { spec: { shotSize: 'CU', mood: 'tense' }, unresolved: [] } }]);
    r.addCuts(A, 2);
    const cutsBefore = r.cuts(A);
    const res = await r.call('shot.fixIssues', { shotId: A, issues: [{ source: 'check', message: 'The shot size and mood do not fit.' }] });
    expect(ok(res)).toMatchObject({ changedFields: ['shotSize', 'mood'] });
    expect(JSON.parse(r.spec(A))).toMatchObject({ shotSize: 'CU' });
    expect(r.cuts(A)).toEqual(cutsBefore);
  });

  it('(f2) undo and redo of a multi-cut fix restore the spec and leave the cuts', async () => {
    const r = await boot([{ kind: 'ok', output: { spec: { shotSize: 'CU', mood: 'tense' }, unresolved: [] } }]);
    r.addCuts(A, 2);
    const cutsBefore = r.cuts(A);
    await r.call('shot.fixIssues', { shotId: A, issues: [{ source: 'check', message: 'The shot size and mood do not fit.' }] });
    const fixed = r.spec(A);
    expect(await r.call('undo', { projectId: r.projectId })).toMatchObject({ ok: true });
    expect(r.spec(A)).toBe(specJson);
    expect(r.cuts(A)).toEqual(cutsBefore);
    expect(await r.call('redo', { projectId: r.projectId })).toMatchObject({ ok: true });
    expect(r.spec(A)).toBe(fixed);
    expect(r.cuts(A)).toEqual(cutsBefore);
  });

  it('(g) a read-only film is refused and the backend is not called', async () => {
    const r = await boot([{ kind: 'ok', output: { spec: { mood: 'x' }, unresolved: [] } }]);
    (r.open as { readOnly: boolean }).readOnly = true;
    const res = await r.call('shot.fixIssues', { shotId: A, issues: [issue] });
    expect(res).toMatchObject({ ok: false, error: { code: 'locked' } });
    expect(r.backend.calls).toHaveLength(0);
    expect(r.spec(A)).toBe(specJson);
  });

  it('(h) an unavailable backend fails and writes nothing', async () => {
    const r = await boot([]);
    const res = await r.call('shot.fixIssues', { shotId: A, issues: [issue] });
    expect(res.ok).toBe(false);
    expect(r.spec(A)).toBe(specJson);
  });

  it('refuses an unknown shot and an empty issue list', async () => {
    const r = await boot([]);
    expect(await r.call('shot.fixIssues', { shotId: '01JZZZZZZZZZZZZZZZZZZZZZ99', issues: [issue] })).toMatchObject({ ok: false, error: { code: 'invalid_request' } });
    expect((await r.call('shot.fixIssues', { shotId: A, issues: [] })).ok).toBe(false);
  });
});
