// take.review (V9-T02): fake backend; the review record is stored on the take and one issue row is written per issue.
// No job, attempt or take is created.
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
import { writeGuide } from '../../film/guide';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

const TI = '01JZZZZZZZZZZZZZZZZZZZZZ11';
const TV = '01JZZZZZZZZZZZZZZZZZZZZZ12';
const good = { endState: { pose: 'crouched at the edge', position: 'left third, on the roof', light: 'cold rim light', props: ['rope'] } };
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-review-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(script?: NonNullable<Parameters<typeof createFakeBackend>[0]>['script']) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script: script ?? [{ kind: 'ok', output: good }] });
  let projects!: ProjectService;
  const sampled: { videoAbs: string; framesDirAbs: string; durationMs: number; frameMs?: number }[] = [];
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const mediaStub = defineModule({
    id: 'media',
    init(ctx) {
      ctx.provide('media', {
        status: () => ({ available: true }),
        enqueueTake: () => undefined,
        enqueueProbe: () => undefined,
        idle: async () => undefined,
        async sampleFrames(a) {
          sampled.push(a);
          const times = [100, 300, 500, 700, 900, 1100];
          return { reused: false, frames: times.map((timeMs, index) => ({ index, timeMs, abs: join(a.framesDirAbs, `${index + 1}.jpg`) })) };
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
  const stream0 = 'app';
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
  const created = ((await call('project.create', { name: 'R' }, stream0)) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, stream0);
  const open: OpenProject = projects.current(created.id)!;
  const sql = open.db.sqlite;
  writeGuide(open, '# Film guide\n\n## Visual style\n\nBlack-and-white noir.', 'user', 1);
  sql.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_roof');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}');
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('cv','n1','shot_video','sh1');
    INSERT INTO card (id,node_id,kind) VALUES ('ci','n1','studio');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('l1','sb1','Day','day');
    INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('sh1','sb1','l1');
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('as','image','sheet','sheets/ana.png','ready','generated','image/png',1);
    UPDATE look SET locked_sheet_asset_id = 'as', locked_at = 1 WHERE id = 'l1';
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('ai','image','take','studio/a.png','ready','generated','image/png',NULL,1);
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('av','video','take','scenes/S012_roof/SH03/takes/T01_std_a.mp4','ready','generated','video/mp4',1200,1);
    INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,mime,created_at) VALUES ('lf','image','keyframe','scenes/S012_roof/SH03/keyframes/last_T01.png','ready','derived','av','image/png',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ11','ci',1,'standard','img','{"prompt":"a fox"}','ready','ai',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ12','cv',1,'standard','seedance-2.5','{"prompt":"a run"}','ready','av',1);
  `);
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, backend, sampled };
}


const count = (sql: { prepare(s: string): { get(): unknown } }, t: string): number => (sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;
const endOf = (r: Awaited<ReturnType<typeof boot>>) => (r.sql.prepare("SELECT end_state_json AS j FROM take WHERE id = ?").get(TV) as { j: string | null }).j;

describe('take.writeEndState', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('take.writeEndState')?.stream).toBe('project');
  });

  it('stores the end state with source claude, replaces a user one, returns it; no job, attempt or take is created', async () => {
    const r = await boot();
    r.sql.prepare("UPDATE take SET end_state_json = ? WHERE id = ?").run(JSON.stringify({ pose: 'u', position: 'u', light: 'u', props: [], source: 'user' }), TV);
    r.sql.exec(`UPDATE shot SET spec_json = '{"subjectAction":"Ana climbs the fire escape"}' WHERE id = 'sh1'`);
    const before = ['job', 'attempt', 'take'].map((t) => count(r.sql, t));
    const res = await r.call('take.writeEndState', { takeId: TV });
    expect(res.ok).toBe(true);
    expect((res as Extract<Result, { ok: true }>).data).toEqual({ takeId: TV, endState: good.endState });
    expect(JSON.parse(endOf(r)!)).toEqual({ ...good.endState, source: 'claude' });
    expect(['job', 'attempt', 'take'].map((t) => count(r.sql, t))).toEqual(before);
    const req = r.backend.calls[0]!.req!;
    expect(req.user).toContain('scenes/S012_roof/SH03/keyframes/last_T01.png');
    expect(req.user).toContain('Ana climbs the fire escape');
    expect(req.user).toContain('Subjects: Ana');
    expect(req.attachments).toHaveLength(1);
  });

  it('an invalid output follows the retry rule and a second invalid output fails without writing', async () => {
    const bad = { endState: { pose: '', position: 'a', light: 'b', props: [] } };
    const r = await boot([{ kind: 'ok', output: bad }, { kind: 'ok', output: good }]);
    expect((await r.call('take.writeEndState', { takeId: TV })).ok).toBe(true);
    expect(r.backend.calls).toHaveLength(2);
    const r2 = await boot([{ kind: 'ok', output: bad }, { kind: 'ok', output: bad }, { kind: 'ok', output: bad }]);
    expect((await r2.call('take.writeEndState', { takeId: TV })).ok).toBe(false);
    expect(endOf(r2)).toBeNull();
  });

  it('refuses no_last_frame while the last-frame asset is missing or not ready, and not_shot_video for other takes; runs nothing', async () => {
    const r = await boot();
    r.sql.exec("UPDATE asset SET state = 'pending' WHERE id = 'lf'");
    expect(JSON.stringify(await r.call('take.writeEndState', { takeId: TV }))).toContain('no_last_frame:');
    r.sql.exec("DELETE FROM asset WHERE id = 'lf'");
    expect(JSON.stringify(await r.call('take.writeEndState', { takeId: TV }))).toContain('no_last_frame:');
    expect(JSON.stringify(await r.call('take.writeEndState', { takeId: TI }))).toContain('not_shot_video:');
    expect(JSON.stringify(await r.call('take.writeEndState', { takeId: '01JZZZZZZZZZZZZZZZZZZZZZZ9' }))).toContain('unknown take');
    expect(r.backend.calls).toHaveLength(0);
    expect(endOf(r)).toBeNull();
  });

  it('CT-09 writing the end state of the approved take marks the next shot needs_review (off: nothing)', async () => {
    const r = await boot([{ kind: 'ok', output: good }, { kind: 'ok', output: good }]);
    r.sql.exec(`
      UPDATE take SET approved_at = 1 WHERE id = '${TV}';
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,chain_prev) VALUES ('sh3','s1','b','SH04',4,'{}',1);
      INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES ('st3',(SELECT id FROM project),'shot','sh3','shot','confirmed',1);
    `);
    const st3 = () => (r.sql.prepare("SELECT status FROM stage_record WHERE id = 'st3'").get() as { status: string }).status;
    r.sql.prepare("UPDATE project SET settings_json = json_set(settings_json,'$.carryContinuity',json('false'))").run();
    expect((await r.call('take.writeEndState', { takeId: TV })).ok).toBe(true);
    expect(st3()).toBe('confirmed');
    r.sql.prepare("UPDATE project SET settings_json = json_set(settings_json,'$.carryContinuity',json('true'))").run();
    expect((await r.call('take.writeEndState', { takeId: TV })).ok).toBe(true);
    expect(st3()).toBe('needs_review');
  });
});
