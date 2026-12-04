// scene.runFixRound / scene.recheckFixRound (V9-T06, RV-06): fake backend, media stub, no network. The provider finishing is simulated by
// setting the new takes `ready` with a video asset.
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
import { discoverCommands } from '../registry';


const SC = '01JZZZZZZZZZZZZZZZZZZZZZS1';
const TK = ['01JZZZZZZZZZZZZZZZZZZZZZ01', '01JZZZZZZZZZZZZZZZZZZZZZ02', '01JZZZZZZZZZZZZZZZZZZZZZ03'];
const clean = { scores: { identity: 4, action: 4, camera: 4, look: 4, technical: 4 }, issues: [], summary: 'Clean.' };
const revised = (p: string) => ({ kind: 'ok' as const, output: { prompt: p, changeNote: 'fix' } });
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-fixround-'))));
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
  const backend = createFakeBackend({ script: [revised('A fox runs, framed wide'), revised('A fox jumps, no text'), { kind: 'ok', output: clean }, { kind: 'ok', output: clean }] });
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const mediaStub = defineModule({
    id: 'media',
    init(ctx) {
      ctx.provide('media', {
        status: () => ({ available: true }),
        enqueueTake: () => undefined,
        enqueueProbe: () => undefined,
        idle: async () => undefined,
        async sampleFrames(a: { framesDirAbs: string }) {
          const times = [100, 300, 500, 700, 900, 1100];
          return { reused: false, frames: times.map((timeMs, index) => ({ index, timeMs, abs: join(a.framesDirAbs, `${index + 1}.jpg`) })) };
        },
        async runQc() {
          return { durationMs: 5000, hasAudio: true, black: [], silences: [], integratedLufs: -16 };
        },
      });
    },
  });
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
    modules: [appDbModule, catalogModule, projectModule, probe, mediaStub, runnerModule],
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
  const sql = open.db.sqlite;
  sql.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
  sql.prepare('INSERT INTO scene (id,order_key,folder_name) VALUES (?,?,?)').run(SC, 'a', 'S012_roof');
  TK.forEach((t, k) => {
    const n = k + 1;
    const shot = `sh${n}`;
    const issue = `01JZZZZZZZZZZZZZZZZZZZZZI${n}`;
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,5,'seedance-2.5','{}','{}','A fox runs')").run(shot, SC, `a${n}`, `SH0${n}`);
    sql.prepare("INSERT INTO card (id,node_id,kind,shot_id,current_take_id,take_count) VALUES (?, 'n1','shot_video',?,?,1)").run(`c${n}`, shot, t);
    const req = { prompt: 'A fox runs', modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { duration: 5 }, relPath: `scenes/S012_roof/SH0${n}/takes/T01_std_720p_seedance-2-5.mp4` };
    const record = { review: { scores: { identity: 4, action: 4, camera: 3, look: 4, technical: 2 }, pass: false, summary: 's', issueIds: [issue], runId: 'r', reviewedAt: 1 }, qc: null, fixRound: null };
    sql.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,usage_json,created_at,review_json) VALUES (?,?,1,0,'standard','seedance-2.5','byteplus',?,'ready',?,1,?)").run(t, `c${n}`, JSON.stringify(req), `{"total_tokens":${n === 1 ? 100 : 250}}`, JSON.stringify(record));
    sql.prepare("INSERT INTO issue (id,take_id,card_kind,model_id,subject_ids_json,category,severity,description,fix_instruction,likely_cause,source,created_at) VALUES (?,?,'shot_video','seedance-2.5','[]',?,'high','bad','fix it','prompt','review',1)").run(issue, t, n === 3 ? 'anatomy_artifact' : 'camera_motion');
  });
  const stream = `project:${created.id}`;
  const finish = (): void => {
    const ids = (sql.prepare("SELECT id, card_id FROM take WHERE number = 2 ORDER BY id").all() as { id: string; card_id: string }[]);
    for (const t of ids) {
      sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES (?,'video','take',?,'ready','generated','video/mp4',1200,1)").run(`av-${t.id}`, `scenes/S012_roof/SH0${t.card_id.slice(1)}/takes/t2.mp4`);
      sql.prepare("UPDATE take SET status = 'ready', output_asset_id = ? WHERE id = ?").run(`av-${t.id}`, t.id);
    }
  };
  return { call: (t: string, p: unknown) => call(t, p, stream), sql, backend, finish };
}

type Ok = Extract<Result, { ok: true }>;
const quoteOf = (amount: number) => ({ amount, unit: 'credits', confidence: 'estimate', items: [{ label: 'credits', amount, unit: 'credits', confidence: 'estimate' }] });
const takeCount = (sql: { prepare(s: string): { get(): unknown } }): number => (sql.prepare('SELECT COUNT(*) AS n FROM take').get() as { n: number }).n;

describe('scene fix round', () => {
  it('commands are registered with the card meta', () => {
    const cmds = discoverCommands();
    expect(cmds.get('scene.runFixRound')?.stream).toBe('project');
    expect(cmds.get('scene.recheckFixRound')?.stream).toBe('project');
  });

  it('batches two prompt fixes, runs them once on a confirmed quote, re-checks once, and refuses repeats', async () => {
    const r = await boot();
    const run = (takeIds: string[], amount: number) => r.call('scene.runFixRound', { sceneId: SC, takeIds, expectedQuote: quoteOf(amount) });

    // stale quote: nothing is created
    const stale = await run([TK[0]!, TK[1]!], 999);
    expect(!stale.ok && stale.error.message).toMatch(/^quote_changed:/);
    expect(takeCount(r.sql)).toBe(3);
    const wrongSet = await run([TK[0]!], 100);
    expect(!wrongSet.ok && wrongSet.error.message).toMatch(/^quote_changed:/);
    expect(takeCount(r.sql)).toBe(3);

    const ok = await run([TK[0]!, TK[1]!], 350);
    expect(ok.ok).toBe(true);
    const data = (ok as Ok).data as { roundId: string; newTakeIds: string[] };
    expect(data.newTakeIds).toHaveLength(2);
    const news = r.sql.prepare("SELECT id, card_id, parent_take_id, status, review_json FROM take WHERE number = 2 ORDER BY card_id").all() as { id: string; card_id: string; parent_take_id: string; status: string; review_json: string }[];
    expect(news.map((t) => [t.card_id, t.parent_take_id, t.status])).toEqual([['c1', TK[0], 'waiting'], ['c2', TK[1], 'waiting']]);
    for (const t of news) expect(JSON.parse(t.review_json)).toMatchObject({ fixRound: { roundId: data.roundId, recheck: 'pending' } });
    expect(takeCount(r.sql)).toBe(5);

    // second run while pending
    const again = await run([TK[0]!, TK[1]!], 350);
    expect(!again.ok && again.error.message).toMatch(/^round_open:/);
    expect(takeCount(r.sql)).toBe(5);

    // recheck before ready
    const early = await r.call('scene.recheckFixRound', { sceneId: SC, roundId: data.roundId });
    expect(!early.ok && early.error.message).toMatch(/^not_ready:/);

    r.finish();
    const done = await r.call('scene.recheckFixRound', { sceneId: SC, roundId: data.roundId });
    expect(done.ok).toBe(true);
    expect([...((done as Ok).data as { reviewed: string[] }).reviewed].sort()).toEqual([...data.newTakeIds].sort());
    for (const t of data.newTakeIds) {
      const rec = JSON.parse((r.sql.prepare('SELECT review_json AS j FROM take WHERE id = ?').get(t) as { j: string }).j) as { review: { pass: boolean } | null; qc: { findings: unknown[] } | null; fixRound: { recheck: string } };
      expect(rec.review?.pass).toBe(true);
      expect(rec.qc).not.toBeNull();
      expect(rec.fixRound.recheck).toBe('done');
    }
    const second = await r.call('scene.recheckFixRound', { sceneId: SC, roundId: data.roundId });
    expect(!second.ok && second.error.message).toMatch(/^already_rechecked:/);
    expect(takeCount(r.sql)).toBe(5);
  });

  it('refuses an empty batch', async () => {
    const r = await boot();
    r.sql.prepare('UPDATE take SET review_json = NULL').run();
    const res = await r.call('scene.runFixRound', { sceneId: SC, takeIds: [], expectedQuote: quoteOf(0) });
    expect(!res.ok && res.error.message).toMatch(/^empty_batch:/);
  });
});
