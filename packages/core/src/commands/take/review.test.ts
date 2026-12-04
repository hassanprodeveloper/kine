// take.review (S20-T04, DL-99 (2)): fake backend; an image take attaches the image, a video take 6 frames; the output is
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
import recorded from '../../llm/steps/__fixtures__/take-review.json';
import { writeGuide } from '../../film/guide';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

const TI = '01JZZZZZZZZZZZZZZZZZZZZZ11';
const TV = '01JZZZZZZZZZZZZZZZZZZZZZ12';
const second = { scores: { identity: 4, action: 4, camera: 4, look: 4, technical: 4 }, issues: [], summary: 'Clean.' };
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
  const backend = createFakeBackend({ script: script ?? [{ kind: 'ok', output: recorded }, { kind: 'ok', output: second }, { kind: 'error', error: { code: 'internal', message: 'boom', retryable: false, at: 1 } }] });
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
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ11','ci',1,'standard','img','{"prompt":"a fox"}','ready','ai',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ12','cv',1,'standard','seedance-2.5','{"prompt":"a run"}','ready','av',1);
  `);
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, backend, sampled };
}


const count = (sql: { prepare(s: string): { get(): unknown } }, t: string): number => (sql.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

describe('take.review', () => {
  it('is registered on the project stream with safe, free meta', () => {
    expect(discoverCommands().get('take.review')?.stream).toBe('project');
  });

  it('writes review issues and the record; pass is false when an axis is below 3; no job, attempt or take row is created', async () => {
    const r = await boot();
    const before = ['job', 'attempt', 'take'].map((t) => count(r.sql, t));
    const res = await r.call('take.review', { takeId: TV });
    expect(res.ok).toBe(true);
    const data = (res as Extract<Result, { ok: true }>).data as { takeId: string; pass: boolean; issueIds: string[] };
    expect(data).toMatchObject({ takeId: TV, pass: false });
    expect(data.issueIds).toHaveLength(2);
    const rows = r.sql.prepare("SELECT * FROM issue ORDER BY created_at, id").all() as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    const first = rows.find((x) => x.id === data.issueIds[0])!;
    expect(first).toMatchObject({ source: 'review', note: null, card_kind: 'shot_video', model_id: 'seedance-2.5', take_id: TV, category: 'character_inconsistency', subject_ids_json: '["sb1"]' });
    expect(JSON.parse(first.pin_json as string)).toEqual({ frameMs: 500 });
    expect(rows.find((x) => x.id === data.issueIds[1])!.pin_json).toBeNull();
    expect(['job', 'attempt', 'take'].map((t) => count(r.sql, t))).toEqual(before);
    const req = r.backend.calls[0]!.req!;
    expect(req.attachments).toHaveLength(6);
    expect(req.user).toContain('- Ana: sheets/ana.png');
    expect(req.user).toContain('Prompt that was sent: a run');
    const rec = JSON.parse((r.sql.prepare("SELECT review_json AS j FROM take WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZ12'").get() as { j: string }).j) as { review: { pass: boolean; issueIds: string[]; scores: Record<string, number>; runId: string } };
    expect(rec.review).toMatchObject({ pass: false, issueIds: data.issueIds, summary: recorded.summary });
    expect(rec.review.runId).not.toBe('');
  });

  it('a second review keeps the first review issue rows and replaces review.issueIds', async () => {
    const r = await boot();
    const a = ((await r.call('take.review', { takeId: TV })) as Extract<Result, { ok: true }>).data as { issueIds: string[] };
    const b = ((await r.call('take.review', { takeId: TV })) as Extract<Result, { ok: true }>).data as { pass: boolean; issueIds: string[] };
    expect(b).toMatchObject({ pass: true, issueIds: [] });
    expect((r.sql.prepare("SELECT id FROM issue WHERE source = 'review'").all() as { id: string }[]).map((x) => x.id).sort()).toEqual([...a.issueIds].sort());
    const rec = JSON.parse((r.sql.prepare("SELECT review_json AS j FROM take WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZ12'").get() as { j: string }).j) as { review: { issueIds: string[] } };
    expect(rec.review.issueIds).toEqual([]);
  });

  it('refuses an image take, a non-shot card, a take without output and an unprobed video, running nothing', async () => {
    const r = await boot();
    r.sql.exec("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZ13','cv',2,'standard','seedance-2.5','{}','failed',NULL,1)");
    const img = await r.call('take.review', { takeId: TI });
    const none = await r.call('take.review', { takeId: '01JZZZZZZZZZZZZZZZZZZZZZ13' });
    expect(img.ok).toBe(false);
    expect(JSON.stringify(img)).toContain('not_reviewable:');
    expect(none.ok).toBe(false);
    expect(JSON.stringify(none)).toContain('not_reviewable:');
    r.sql.exec("UPDATE asset SET duration_ms = NULL WHERE id = 'av'");
    expect(JSON.stringify(await r.call('take.review', { takeId: TV }))).toContain('not been probed');
    expect(JSON.stringify(await r.call('take.review', { takeId: '01JZZZZZZZZZZZZZZZZZZZZZZ9' }))).toContain('unknown take');
    expect(r.backend.calls).toHaveLength(0);
    expect(count(r.sql, 'issue')).toBe(0);
  });

  it('a failed run writes nothing and returns its error', async () => {
    const r = await boot();
    await r.call('take.review', { takeId: TV });
    await r.call('take.review', { takeId: TV });
    const before = count(r.sql, 'issue');
    const recBefore = (r.sql.prepare("SELECT review_json AS j FROM take WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZ12'").get() as { j: string }).j;
    const res = await r.call('take.review', { takeId: TV });
    expect(res.ok).toBe(false);
    expect(count(r.sql, 'issue')).toBe(before);
    expect((r.sql.prepare("SELECT review_json AS j FROM take WHERE id = '01JZZZZZZZZZZZZZZZZZZZZZ12'").get() as { j: string }).j).toBe(recBefore);
  });

  describe('lessons from review issues (V9-T07, DL-100)', () => {
    const TV2 = '01JZZZZZZZZZZZZZZZZZZZZZ14';
    const reviewOut = { scores: { identity: 2, action: 4, camera: 4, look: 4, technical: 4 }, issues: [{ axis: 'identity', category: 'character_inconsistency', severity: 'high', description: 'Hair differs.', fixInstruction: 'Long dark hair.', likelyCause: 'reference', frame: 2 }], summary: 'Identity drifts.' };
    const lessonOut = { lesson: 'Keep her hair long and dark.' };
    const addTake = (r: Awaited<ReturnType<typeof boot>>, id = TV2, request = '{"prompt":"b"}') =>
      r.sql.prepare("INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES (?,'cv',2,'standard','seedance-2.5',?,'ready','av',2)").run(id, request);

    it('two reviews of one subject make one proposed lesson that lists both takes; one review makes none', async () => {
      const r = await boot([{ kind: 'ok', output: reviewOut }, { kind: 'ok', output: reviewOut }, { kind: 'ok', output: lessonOut }]);
      addTake(r);
      await r.call('take.review', { takeId: TV });
      expect(count(r.sql, 'lesson')).toBe(0);
      const res = await r.call('take.review', { takeId: TV2 });
      expect(res.ok).toBe(true);
      const lessons = r.sql.prepare('SELECT id, status, category FROM lesson').all() as { id: string; status: string; category: string }[];
      expect(lessons).toHaveLength(1);
      expect(lessons[0]).toMatchObject({ status: 'proposed', category: 'character_inconsistency' });
      const linked = r.sql.prepare('SELECT DISTINCT lesson_id AS l FROM issue').all();
      expect(linked).toEqual([{ l: lessons[0]!.id }]);
      const evidence = (r.sql.prepare('SELECT DISTINCT take_id AS t FROM issue WHERE lesson_id = ? ORDER BY take_id').all(lessons[0]!.id) as { t: string }[]).map((x) => x.t);
      expect(evidence).toEqual([TV, TV2]);
    });

    it('counts a regression when a revised take given an approved lesson gets the same category', async () => {
      const r = await boot([{ kind: 'ok', output: reviewOut }]);
      r.sql.exec(`INSERT INTO llm_run (id,step,backend,status,lessons_json,started_at) VALUES ('run1','take.revise','fake','done','["La"]',1);
        INSERT INTO lesson (id,text,status,category,scope_kind,evidence_count,regress_count,created_at,updated_at) VALUES ('La','x','approved','character_inconsistency','film',1,0,1,1);`);
      addTake(r, TV2, '{"prompt":"b","revise":{"runId":"run1"}}');
      expect((await r.call('take.review', { takeId: TV2 })).ok).toBe(true);
      expect(r.sql.prepare("SELECT regress_count AS n FROM lesson WHERE id = 'La'").get()).toEqual({ n: 1 });
    });

    it('a failing lesson.propose leaves the review stored', async () => {
      const r = await boot([{ kind: 'ok', output: reviewOut }, { kind: 'ok', output: reviewOut }, { kind: 'error', error: { code: 'internal', message: 'boom', retryable: false, at: 1 } }]);
      addTake(r);
      await r.call('take.review', { takeId: TV });
      const res = await r.call('take.review', { takeId: TV2 });
      expect(res.ok).toBe(true);
      expect(count(r.sql, 'lesson')).toBe(0);
      expect(count(r.sql, 'issue')).toBe(2);
      expect((r.sql.prepare("SELECT review_json AS j FROM take WHERE id = ?").get(TV2) as { j: string }).j).toContain('Identity drifts');
    });
  });
});
