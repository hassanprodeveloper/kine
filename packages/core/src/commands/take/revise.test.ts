// take.revise + take.reviseEstimate (S20-T05, DL-99 (4)): a new take on the same card from the chosen issues (fake backend).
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
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';

const T1 = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
const I1 = '01JZZZZZZZZZZZZZZZZZZZZZB1';
const I2 = '01JZZZZZZZZZZZZZZZZZZZZZB2';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-trevise-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script: [{ kind: 'ok', output: { prompt: 'A fox runs with four legs', changeNote: 'legs' } }, { kind: 'ok', output: { prompt: 'A fox runs', spec: { nope: 1 }, changeNote: 'x' } }] });
  let projects!: ProjectService;
  let catalog!: { get(id: string): { capabilities: { refs: { images: number } } } };
  const probe = defineModule({ id: 'probe', dependsOn: ['project', 'catalog'], init: (c) => void ((projects = c.get('projects')), (catalog = c.get('catalog') as unknown as typeof catalog)) });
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
  const open: OpenProject = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  const sql = open.db.sqlite;
  sql.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
  sql.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
  sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
  sql.prepare("INSERT INTO card (id,node_id,kind,shot_id,current_take_id,take_count) VALUES ('c1','n1','shot_video','sh1',?,1)").run(T1);
  const req = { prompt: 'A fox runs', modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { duration: 5 }, relPath: 'scenes/S012_rooftop/SH03/takes/T01_std_720p_seedance-2-5.mp4' };
  sql.prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, usage_json, created_at) VALUES (?, 'c1', 1, 0, 'standard', 'seedance-2.5', 'byteplus', ?, 'ready', '{\"total_tokens\":108900}', 1)").run(T1, JSON.stringify(req));
  for (const id of [I1, I2]) {
    sql.prepare("INSERT INTO issue (id, take_id, card_kind, model_id, subject_ids_json, category, severity, description, fix_instruction, likely_cause, source, created_at) VALUES (?, ?, 'shot_video', 'seedance-2.5', '[]', 'anatomy_artifact', 'high', 'six legs', 'show four legs', 'prompt', 'user', 1)").run(id, T1);
  }
  return { call: (t: string, p: unknown) => call(t, p, stream), sent, sql, backend, catalog };
}


describe('take.revise', () => {
  it('creates take 2 on the same card with the parent, model, settings and relPath for T02, the revised prompt; issues resolved', async () => {
    const r = await boot();
    const res = await r.call('take.revise', { fromTakeId: T1, issueIds: [I1, I2], withLessons: true });
    expect(res.ok).toBe(true);
    const takes = r.sql.prepare('SELECT * FROM take ORDER BY number').all() as Record<string, unknown>[];
    expect(takes).toHaveLength(2);
    expect(takes[1]).toMatchObject({ card_id: 'c1', number: 2, parent_take_id: T1, model_id: 'seedance-2.5', provider: 'byteplus', kind: 'standard', status: 'waiting' });
    expect(res.ok && res.data).toEqual({ takeId: takes[1]!['id'] });
    const body = JSON.parse(takes[1]!['request_json'] as string);
    expect(body).toMatchObject({ prompt: 'A fox runs with four legs', durationSec: 5, settings: { duration: 5 }, relPath: 'scenes/S012_rooftop/SH03/takes/T02_std_720p_seedance-2-5.mp4', revise: { fromTakeId: T1, withLessons: true } });
    expect(r.backend.calls[0]!.req!.user).toContain('show four legs');
    const resolved = r.sql.prepare('SELECT resolved_by_take_id AS r FROM issue ORDER BY id').all();
    expect(resolved).toEqual([{ r: takes[1]!['id'] }, { r: takes[1]!['id'] }]);
    expect(r.sql.prepare("SELECT current_take_id AS c, take_count AS n FROM card WHERE id = 'c1'").get()).toEqual({ c: takes[1]!['id'], n: 2 });
    expect(takes[0]).toMatchObject({ id: T1, status: 'ready' }); // source untouched
  });

  it('stores an edited note on the issue row before the work and the revise step uses it; an edit for an unticked issue is invalid_request', async () => {
    const r = await boot();
    const bad = await r.call('take.revise', { fromTakeId: T1, issueIds: [I1], withLessons: false, issueEdits: [{ issueId: I2, note: 'nope' }] });
    expect(!bad.ok && bad.error.code).toBe('invalid_request');
    expect(r.sql.prepare('SELECT COUNT(*) AS n FROM take').get()).toEqual({ n: 1 });
    const res = await r.call('take.revise', { fromTakeId: T1, issueIds: [I1, I2], withLessons: false, issueEdits: [{ issueId: I1, note: 'exactly four legs, no more' }] });
    expect(res.ok).toBe(true);
    expect(r.sql.prepare('SELECT note FROM issue WHERE id = ?').get(I1)).toEqual({ note: 'exactly four legs, no more' });
    expect(r.backend.calls[0]!.req!.user).toContain('exactly four legs, no more');
    expect(r.backend.calls[0]!.req!.user).toContain('show four legs');
  });

  it('refuses a setting the model does not have, an unknown issue and no issues; creates nothing', async () => {
    const r = await boot();
    await r.call('take.revise', { fromTakeId: T1, issueIds: [I1], withLessons: false }); // consumes script 1
    const bad = await r.call('take.revise', { fromTakeId: T1, issueIds: [I1], withLessons: false }); // script 2: spec nope
    expect(!bad.ok && bad.error.code).toBe('invalid_request');
    const other = await r.call('take.revise', { fromTakeId: T1, issueIds: ['01JZZZZZZZZZZZZZZZZZZZZZB9'], withLessons: false });
    expect(!other.ok && other.error.code).toBe('invalid_request');
    expect(r.sql.prepare('SELECT COUNT(*) AS n FROM take').get()).toEqual({ n: 2 });
  });

  it('sends only matching approved lessons, records them and counts the use; withLessons false sends none and records []', async () => {
    const r = await boot();
    const ins = r.sql.prepare("INSERT INTO lesson (id, text, status, category, scope_kind, scope_id, model_id, card_kind, evidence_count, updated_at) VALUES (?,?,'approved','composition',?,?,?,?,1,1)");
    ins.run('L-model', 'MODEL-LESSON keep legs at four', 'model', 'seedance-2.5', 'seedance-2.5', 'shot_video');
    ins.run('L-other-model', 'OTHER-MODEL-LESSON', 'model', 'kling', 'kling', 'shot_video');
    ins.run('L-look', 'LOOK-LESSON', 'look', 'no-such-look', null, null);
    await r.call('take.revise', { fromTakeId: T1, issueIds: [I1], withLessons: true });
    const user = r.backend.calls[0]!.req!.user;
    expect(user).toContain('# Lessons for this generation');
    expect(user).toContain('MODEL-LESSON');
    expect(user).not.toContain('OTHER-MODEL-LESSON');
    expect(user).not.toContain('LOOK-LESSON');
    expect(r.sql.prepare('SELECT lessons_json AS l FROM llm_run ORDER BY started_at LIMIT 1').get()).toEqual({ l: '["L-model"]' });
    expect(r.sql.prepare("SELECT applied_count AS n, last_applied_at AS t FROM lesson WHERE id = 'L-model'").get()).toEqual({ n: 1, t: 5000 });
    expect(r.sql.prepare("SELECT applied_count AS n FROM lesson WHERE id = 'L-look'").get()).toEqual({ n: 0 });
    await r.call('take.revise', { fromTakeId: T1, issueIds: [I1], withLessons: false });
    expect(r.backend.calls[1]!.req!.user).not.toContain('MODEL-LESSON');
    expect(r.sql.prepare('SELECT lessons_json AS l FROM llm_run ORDER BY rowid DESC LIMIT 1').get()).toEqual({ l: '[]' });
    expect(r.sql.prepare("SELECT applied_count AS n FROM lesson WHERE id = 'L-model'").get()).toEqual({ n: 1 });
  });
});
