// DL-99 end to end (S20-T09, plan 7.6), headless: report → analyse (6 frames) → revise → new take finishes → select new → select old.
// Fake backend with recorded outputs; media is a stub that samples frames; the new take is finished by hand (no provider runs).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../src/app/app-db.module';
import catalogModule from '../src/catalog.module';
import { createEngine, type Engine } from '../src/engine';
import type { HostPorts, Timers, Transport } from '../src/host/ports';
import { createFakeBackend } from '../src/llm/backends/fake';
import { createStepRunner } from '../src/llm/runner';
import { discoverSteps } from '../src/llm/steps/registry';
import analysed from '../src/llm/steps/__fixtures__/take-analyze-issue.json';
import { defineModule } from '../src/modules';
import projectModule from '../src/project/project.module';
import type { OpenProject, ProjectService } from '../src/project/service';

const T1 = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
type Result = Extract<Envelope, { kind: 'result' }>;
type Ok = Extract<Result, { ok: true }>;
const migrations = resolve(__dirname, '../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-issuerev-'))));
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
  const backend = createFakeBackend({ script: [{ kind: 'ok', output: analysed }, { kind: 'ok', output: { prompt: 'A fox runs with four legs', changeNote: 'legs' } }] });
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
          return { reused: false, frames: [100, 300, 500, 700, 900, 1100].map((timeMs, index) => ({ index, timeMs, abs: join(a.framesDirAbs, `${index + 1}.jpg`) })) };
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
    modules: [appDbModule, catalogModule, projectModule, probe, mediaStub as never, runnerModule],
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
  sql.prepare("INSERT INTO card (id,node_id,kind,shot_id,current_take_id,take_count) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZC1','n1','shot_video','sh1',?,1)").run(T1);
  sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('av1','video','take','scenes/S012_rooftop/SH03/takes/T01_std_720p_seedance-2-5.mp4','ready','generated','video/mp4',1200,1)").run();
  const req = { prompt: 'A fox runs', modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { duration: 5 }, references: [{ assetId: 'ref1' }], relPath: 'scenes/S012_rooftop/SH03/takes/T01_std_720p_seedance-2-5.mp4' };
  sql.prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at) VALUES (?, '01JZZZZZZZZZZZZZZZZZZZZZC1', 1, 0, 'standard', 'seedance-2.5', 'byteplus', ?, 'ready', 'av1', 1)").run(T1, JSON.stringify(req));
  return { call: (t: string, p: unknown) => call(t, p, stream), sql, backend, req };
}

describe('issue-driven revise (DL-99)', () => {
  it('report → analyse → revise → finish → select new → select old; nothing deleted', async () => {
    const r = await boot();
    const sql = r.sql;
    const rep = await r.call('take.reportIssue', { takeId: T1, note: 'six legs', pin: { frameMs: 400 } });
    expect(rep.ok).toBe(true);
    const issueId = ((rep as Ok).data as { issueId: string }).issueId;

    const an = await r.call('take.analyzeIssue', { issueId });
    expect(an.ok).toBe(true);
    const issueIds = ((an as Ok).data as { issueIds: string[] }).issueIds;
    expect(issueIds[0]).toBe(issueId);
    expect(r.backend.calls[0]!.req!.attachments).toHaveLength(6); // frames sampled, not the whole video
    expect(r.backend.calls[0]!.req!.attachments[0]!.relPath).toBe(`scenes/S012_rooftop/SH03/keyframes/frames/${T1}/01.jpg`);

    const rev = await r.call('take.revise', { fromTakeId: T1, issueIds, withLessons: false });
    expect(rev.ok).toBe(true);
    const newId = ((rev as Ok).data as { takeId: string }).takeId;
    const t2 = sql.prepare('SELECT * FROM take WHERE id = ?').get(newId) as Record<string, unknown>;
    expect(t2).toMatchObject({ card_id: '01JZZZZZZZZZZZZZZZZZZZZZC1', number: 2, parent_take_id: T1, model_id: 'seedance-2.5', provider: 'byteplus', status: 'waiting' });
    const body = JSON.parse(t2['request_json'] as string);
    expect(body).toMatchObject({ prompt: 'A fox runs with four legs', settings: { duration: 5 }, durationSec: 5, references: [{ assetId: 'ref1' }] });
    expect(body.relPath).toContain('T02_');
    const resolved = sql.prepare('SELECT resolved_by_take_id AS r FROM issue WHERE take_id = ?').all(T1) as { r: string }[];
    expect(resolved).toHaveLength(issueIds.length);
    expect(resolved.every((x) => x.r === newId)).toBe(true);
    const runs = sql.prepare('SELECT step, status FROM llm_run ORDER BY started_at, id').all() as { step: string; status: string }[];
    expect(runs.map((x) => x.step).sort()).toEqual(['take.analyzeIssue', 'take.revise'].sort());
    expect(runs.every((x) => x.status !== 'failed')).toBe(true);

    // The new take finishes (no provider runs here).
    sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('av2','video','take',?,'ready','generated','video/mp4',1200,2)").run(body.relPath);
    sql.prepare("UPDATE take SET status = 'ready', output_asset_id = 'av2' WHERE id = ?").run(newId);

    const sel = await r.call('take.select', { takeId: newId });
    expect(sel.ok ? 'ok' : JSON.stringify(sel.error)).toBe('ok');
    expect(sql.prepare("SELECT current_take_id AS c, selected_take_id AS s FROM card WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZC1'").get()).toEqual({ c: newId, s: newId });
    expect((await r.call('take.select', { takeId: T1 })).ok).toBe(true);
    expect(sql.prepare("SELECT current_take_id AS c, selected_take_id AS s FROM card WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZC1'").get()).toEqual({ c: T1, s: T1 });

    // Nothing deleted; the source take is unchanged.
    expect(sql.prepare('SELECT COUNT(*) AS n FROM take WHERE deleted_at IS NULL').get()).toEqual({ n: 2 });
    expect(sql.prepare('SELECT COUNT(*) AS n FROM asset').get()).toEqual({ n: 2 });
    const t1 = sql.prepare('SELECT status, output_asset_id, request_json FROM take WHERE id = ?').get(T1) as Record<string, string>;
    expect(t1).toMatchObject({ status: 'ready', output_asset_id: 'av1' });
    expect(JSON.parse(t1['request_json']!)).toEqual(r.req);
  });
});
