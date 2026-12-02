// DL-100 end to end (S21-T08, plan 8.6), headless: a lesson learned on look A reaches only look-A generations.
// Two takes of look A with the same category → proposed → approved → revise of a look-A shot gets it and records lessons_json;
// a look-B revise and studio.refinePrompt get none; film.md never holds lesson text; two regressions retire it.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
import { LESSONS_HEADING } from '../src/llm/context/film-context';
import { buildFilmMarkdown, FILM_CONTEXT_REL_PATH, writeFilmContext } from '../src/context/film';
import { defineModule } from '../src/modules';
import projectModule from '../src/project/project.module';
import type { OpenProject, ProjectService } from '../src/project/service';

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

const LESSON = 'Show exactly five fingers on every hand in every frame.';
const analysis = { issues: [{ category: 'anatomy_artifact', severity: 'high', description: 'Six fingers on the right hand.', fixInstruction: 'Show five fingers.', likelyCause: 'model_limit' }], summary: 'A hand artifact.' };
const revised = { prompt: 'A fox runs with four legs', changeNote: 'legs' };
const refined = { prompt: 'A dog on a beach, golden light', charCount: 30 };

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script: [] });
  let projects!: ProjectService;
  let runner!: ReturnType<typeof createStepRunner>;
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
      runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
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
  const sql = open.db.sqlite;
  sql.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_roof');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('lA','sb1','Day','day');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('lB','sb1','Night','night');
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,duration_ms,created_at) VALUES ('av','video','take','scenes/S012_roof/SH01/takes/t.mp4','ready','generated','video/mp4',1200,1);`);
  const req = { prompt: 'A fox runs', modelId: 'seedance-2.5', provider: 'byteplus', durationSec: 5, settings: { duration: 5 }, relPath: 'scenes/S012_roof/SH01/takes/T01_std_720p_seedance-2-5.mp4' };
  // Look A: one card with two takes (the same category recurs); look B: another card. Each take has one reported issue.
  sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,5,?,?,?,?)').run('sh1', 's1', 'a1', 'SH01', 'seedance-2.5', '{}', '{}', 'A fox runs');
  sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,5,?,?,?,?)').run('sh3', 's1', 'a3', 'SH03', 'seedance-2.5', '{}', '{}', 'A fox runs');
  sql.prepare('INSERT INTO card (id,node_id,kind,shot_id,look_id,current_take_id,take_count) VALUES (?,?,?,?,?,?,?)').run('c1', 'n1', 'shot_video', 'sh1', 'lA', '01JZZZZZZZZZZZZZZZZZZZZZT2', 2);
  sql.prepare('INSERT INTO card (id,node_id,kind,shot_id,look_id,current_take_id,take_count) VALUES (?,?,?,?,?,?,?)').run('c3', 'n1', 'shot_video', 'sh3', 'lB', '01JZZZZZZZZZZZZZZZZZZZZZT3', 1);
  for (const [n, card] of [['1', 'c1'], ['2', 'c1'], ['3', 'c3']] as const) {
    const number = n === '2' ? 2 : 1;
    sql.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,output_asset_id,created_at) VALUES (?,?,?,0,'standard','seedance-2.5','byteplus',?,'ready','av',1)").run(`01JZZZZZZZZZZZZZZZZZZZZZT${n}`, card, number, JSON.stringify(req));
    sql.prepare("INSERT INTO issue (id,take_id,card_kind,model_id,subject_ids_json,source,note,created_at) VALUES (?,?,'shot_video','seedance-2.5','[]','user','six fingers',1)").run(`01JZZZZZZZZZZZZZZZZZZZZZB${n}`, `01JZZZZZZZZZZZZZZZZZZZZZT${n}`);
  }
  const ok = (output: unknown) => backend.push({ kind: 'ok', output });
  const lastUser = (): string => backend.calls[backend.calls.length - 1]!.req!.user;
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, backend, ok, lastUser, runner: () => runner, open };
}

describe('lessons stay scoped (DL-100)', () => {
  it('a look-A lesson reaches only look-A revises; never look B, studio.refinePrompt or film.md; two regressions retire it', async () => {
    const r = await boot();
    const sql = r.sql;
    const data = (res: Result) => (res as Ok).data as { issueIds: string[]; lessonIds?: string[] };

    // Two takes of look A with the same category → one proposed lesson (the first take alone is not enough).
    r.ok(analysis);
    const first = await r.call('take.analyzeIssue', { issueId: '01JZZZZZZZZZZZZZZZZZZZZZB1' });
    expect(first.ok ? 'ok' : JSON.stringify(first.error)).toBe('ok');
    expect(sql.prepare('SELECT COUNT(*) AS n FROM lesson').get()).toEqual({ n: 0 });
    r.ok(analysis);
    r.ok({ lesson: LESSON });
    expect((await r.call('take.analyzeIssue', { issueId: '01JZZZZZZZZZZZZZZZZZZZZZB2' })).ok).toBe(true);
    const lessons = sql.prepare('SELECT id, text, status, scope_kind, scope_id, evidence_count FROM lesson').all() as Record<string, unknown>[];
    expect(lessons).toEqual([expect.objectContaining({ text: LESSON, status: 'proposed', scope_kind: 'look', scope_id: 'lA', evidence_count: 2 })]);
    const lessonId = lessons[0]!['id'] as string;

    // A proposed lesson is not injected yet.
    r.ok(analysis);
    const a3 = data(await r.call('take.analyzeIssue', { issueId: '01JZZZZZZZZZZZZZZZZZZZZZB3' }));
    r.ok(revised);
    expect((await r.call('take.revise', { fromTakeId: '01JZZZZZZZZZZZZZZZZZZZZZT3', issueIds: a3.issueIds, withLessons: true })).ok).toBe(true);
    expect(r.lastUser()).not.toContain(LESSON);

    // film.md comes from the engine's own writer, with the empty Lessons section; no lesson text may ever reach it.
    writeFilmContext(r.open, buildFilmMarkdown({ scenes: [], subjects: [] }), 'user', 1);
    const filmMdAbs = join(r.open.root, FILM_CONTEXT_REL_PATH);
    const filmMd = readFileSync(filmMdAbs, 'utf8');
    const revCount = () => sql.prepare('SELECT COUNT(*) AS n FROM film_context_rev').get();
    expect(filmMd).toMatch(/## Lessons\n\n_Not set yet\._/);
    expect(revCount()).toEqual({ n: 1 });
    const filmMdUnchanged = () => {
      expect(readFileSync(filmMdAbs, 'utf8')).toBe(filmMd);
      expect(filmMd).not.toContain(LESSON);
      expect(revCount()).toEqual({ n: 1 });
    };

    // Approve; a revise of a look-A shot gets the block and records it.
    expect((await r.call('lesson.approve', { lessonId })).ok).toBe(true);
    const a1 = (sql.prepare('SELECT id FROM issue WHERE take_id = ? ORDER BY id').all('01JZZZZZZZZZZZZZZZZZZZZZT1') as { id: string }[]).map((x) => x.id);
    r.ok(revised);
    const revA = await r.call('take.revise', { fromTakeId: '01JZZZZZZZZZZZZZZZZZZZZZT1', issueIds: a1, withLessons: true });
    expect(revA.ok).toBe(true);
    expect(r.lastUser()).toContain(LESSONS_HEADING);
    expect(r.lastUser()).toContain(`- ${LESSON}`);
    const runA = sql.prepare("SELECT id, lessons_json FROM llm_run WHERE step = 'take.revise' ORDER BY started_at DESC, rowid DESC LIMIT 1").get() as { id: string; lessons_json: string };
    expect(JSON.parse(runA.lessons_json)).toEqual([lessonId]);
    expect(sql.prepare('SELECT applied_count AS n FROM lesson WHERE id = ?').get(lessonId)).toEqual({ n: 1 });
    filmMdUnchanged();

    // A look-B revise gets none (and records []).
    const a3ids = (sql.prepare('SELECT id FROM issue WHERE take_id = ? ORDER BY id').all('01JZZZZZZZZZZZZZZZZZZZZZT3') as { id: string }[]).map((x) => x.id);
    r.ok(revised);
    expect((await r.call('take.revise', { fromTakeId: '01JZZZZZZZZZZZZZZZZZZZZZT3', issueIds: a3ids, withLessons: true })).ok).toBe(true);
    expect(r.lastUser()).not.toContain(LESSON);
    expect(r.lastUser()).not.toContain(LESSONS_HEADING);
    const runB = sql.prepare("SELECT lessons_json FROM llm_run WHERE step = 'take.revise' ORDER BY started_at DESC, rowid DESC LIMIT 1").get() as { lessons_json: string };
    expect(JSON.parse(runB.lessons_json)).toEqual([]);

    // studio.refinePrompt has no generation key: no lessons, run records null.
    r.ok(refined);
    const nodeId = 'n1';
    const refine = await r.runner().runStep(
      { project: r.open },
      { stepId: 'studio.refinePrompt', nodeId, input: { nodeId, prompt: 'a dog on a beach', modality: 'image', capabilities: { modelId: 'seedream-5.5', promptMaxChars: 100, referenceSyntax: '[image 1]' }, options: {}, references: [] } },
    );
    expect(refine.ok).toBe(true);
    expect(r.lastUser()).not.toContain(LESSON);
    expect(r.lastUser()).not.toContain(LESSONS_HEADING);
    expect(sql.prepare("SELECT lessons_json AS l FROM llm_run WHERE step = 'studio.refinePrompt'").get()).toEqual({ l: null });

    // A regression retires it: the look-A revise run's take is analysed twice with the same category.
    const newTake = (revA as Ok).data as { takeId: string };
    sql.prepare("UPDATE take SET status = 'ready', output_asset_id = 'av' WHERE id = ?").run(newTake.takeId);
    for (const id of ['01JZZZZZZZZZZZZZZZZZZZZZR1', '01JZZZZZZZZZZZZZZZZZZZZZR2']) {
      sql.prepare("INSERT INTO issue (id,take_id,card_kind,model_id,subject_ids_json,source,note,created_at) VALUES (?,?,'shot_video','seedance-2.5','[]','user','still six',2)").run(id, newTake.takeId);
      r.ok(analysis);
      r.ok({ lesson: null });
      expect((await r.call('take.analyzeIssue', { issueId: id })).ok).toBe(true);
    }
    expect(sql.prepare('SELECT status, regress_count AS n FROM lesson WHERE id = ?').get(lessonId)).toEqual({ status: 'retired', n: 2 });

    filmMdUnchanged();

    // Retired: the next look-A revise gets no block.
    const a2ids = (sql.prepare('SELECT id FROM issue WHERE take_id = ? ORDER BY id').all('01JZZZZZZZZZZZZZZZZZZZZZT2') as { id: string }[]).map((x) => x.id);
    r.ok(revised);
    expect((await r.call('take.revise', { fromTakeId: '01JZZZZZZZZZZZZZZZZZZZZZT2', issueIds: a2ids, withLessons: true })).ok).toBe(true);
    expect(r.lastUser()).not.toContain(LESSON);
    filmMdUnchanged();
  }, 30_000);
});
