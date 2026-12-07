// take.analyzeIssue (S20-T04, DL-99 (2)): fake backend; an image take attaches the image, a video take 6 frames; the output is
// stored as issue rows (first replaces the reported row, the rest are added, all source `user`).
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
import recorded from '../../llm/steps/__fixtures__/take-analyze-issue.json';
import { writeGuide } from '../../film/guide';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

const I1 = '01JZZZZZZZZZZZZZZZZZZZZZ01';
const I2 = '01JZZZZZZZZZZZZZZZZZZZZZ02';
const I3 = '01JZZZZZZZZZZZZZZZZZZZZZ03';
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-analyze-'))));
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
  const backend = createFakeBackend({ script: [{ kind: 'ok', output: recorded }, { kind: 'ok', output: recorded }, { kind: 'ok', output: { issues: [], summary: 'Nothing found.' } }] });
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
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('av','video','take','scenes/S012_roof/SH03/takes/t.mp4','ready','generated','video/mp4',1200,1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('ti','ci',1,'standard','img','{"prompt":"a fox"}','ready','ai',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('tv','cv',1,'standard','seedance-2.5','{"prompt":"a run"}','ready','av',1);
  `);
  const report = (id: string, takeId: string, cardKind: string, subjects: string[], pin: string | null) =>
    sql.prepare("INSERT INTO issue (id,take_id,card_kind,model_id,subject_ids_json,source,note,pin_json,created_at) VALUES (?,?,?,?,?,'user','six fingers',?,1)").run(id, takeId, cardKind, 'm', JSON.stringify(subjects), pin);
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, backend, sampled, report };
}

describe('take.analyzeIssue', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('take.analyzeIssue')?.stream).toBe('project');
  });

  it('an image take attaches the image; first issue replaces the row, the rest are added, all source user', async () => {
    const r = await boot();
    r.report(I1, 'ti', 'studio', [], null);
    const res = await r.call('take.analyzeIssue', { issueId: I1 });
    expect(res.ok).toBe(true);
    const data = (res as Extract<Result, { ok: true }>).data as { issueIds: string[]; summary: string };
    expect(data.summary).toBe(recorded.summary);
    expect(data.issueIds).toHaveLength(2);
    expect(data.issueIds[0]).toBe(I1);
    const req = r.backend.calls[0]!.req!;
    expect(req.attachments.map((a) => a.relPath)).toEqual(['studio/a.png']);
    expect(req.user).toContain('Black-and-white noir.');
    expect(req.user).toContain('{"prompt":"a fox"}');
    const rows = r.sql.prepare('SELECT * FROM issue ORDER BY created_at, id').all() as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    expect(rows.find((x) => x.id === I1)).toMatchObject({ category: 'anatomy_artifact', severity: 'high', likely_cause: 'model_limit', source: 'user', note: 'six fingers', take_id: 'ti' });
    expect(rows.find((x) => x.id !== I1)).toMatchObject({ category: 'outfit_or_prop_drift', likely_cause: 'prompt', source: 'user', note: 'six fingers', take_id: 'ti' });
  });

  it('counts a regression on a lesson the take\'s run had (same category only) and retires it at two (DL-100 (5))', async () => {
    const r = await boot();
    r.sql.exec(`INSERT INTO llm_run (id,step,backend,status,lessons_json,started_at) VALUES ('run1','take.revise','fake','done','["La","Lb"]',1);
      UPDATE take SET request_json = '{"prompt":"a fox","revise":{"runId":"run1"}}' WHERE id = 'ti';
      INSERT INTO lesson (id,text,status,category,scope_kind,evidence_count,regress_count,created_at,updated_at) VALUES ('La','x','approved','anatomy_artifact','film',1,0,1,1);
      INSERT INTO lesson (id,text,status,category,scope_kind,evidence_count,regress_count,created_at,updated_at) VALUES ('Lb','y','approved','camera_motion','film',1,0,1,1);`);
    r.report(I1, 'ti', 'studio', [], null);
    r.report(I2, 'ti', 'studio', [], null);
    await r.call('take.analyzeIssue', { issueId: I1 });
    const st = () => r.sql.prepare("SELECT id, status, regress_count AS n FROM lesson ORDER BY id").all();
    expect(st()).toEqual([{ id: 'La', status: 'approved', n: 1 }, { id: 'Lb', status: 'approved', n: 0 }]);
    await r.call('take.analyzeIssue', { issueId: I2 });
    expect(st()).toEqual([{ id: 'La', status: 'retired', n: 2 }, { id: 'Lb', status: 'approved', n: 0 }]);
    const ev = (r.sql.prepare("SELECT entity_id AS id, payload_json AS p FROM event WHERE type = 'lesson.upserted' ORDER BY seq").all() as { id: string; p: string }[]).map((e) => [e.id, JSON.parse(e.p)]);
    expect(ev).toEqual([['La', { regress_count: 1, updated_at: expect.any(Number) }], ['La', { status: 'retired', regress_count: 2, updated_at: expect.any(Number) }]]);
  });

  it('a video take attaches 6 frames (with the pinned time) and lists the locked sheet of its subject', async () => {
    const r = await boot();
    r.report(I2, 'tv', 'shot_video', ['sb1'], '{"frameMs":400}');
    const res = await r.call('take.analyzeIssue', { issueId: I2 });
    expect(res.ok).toBe(true);
    expect(r.sampled[0]).toMatchObject({ durationMs: 1200, frameMs: 400 });
    expect(r.sampled[0]!.framesDirAbs.endsWith('scenes/S012_roof/SH03/keyframes/frames/tv')).toBe(true);
    const req = r.backend.calls[0]!.req!;
    expect(req.attachments).toHaveLength(6);
    expect(req.attachments[0]!.relPath).toBe('scenes/S012_roof/SH03/keyframes/frames/tv/01.jpg');
    expect(req.user).toContain('- Ana: sheets/ana.png');
  });

  it('keeps the row and returns the summary when Claude finds nothing; unknown issue is refused', async () => {
    const r = await boot();
    r.report(I3, 'ti', 'studio', [], null);
    r.backend.calls.length = 0;
    await r.call('take.analyzeIssue', { issueId: I3 });
    await r.call('take.analyzeIssue', { issueId: I3 });
    const third = await r.call('take.analyzeIssue', { issueId: I3 });
    expect((third as Extract<Result, { ok: true }>).data).toEqual({ issueIds: [I3], summary: 'Nothing found.' });
    const bad = await r.call('take.analyzeIssue', { issueId: '01JZZZZZZZZZZZZZZZZZZZZZZ9' });
    expect(bad.ok).toBe(false);
  });
});
