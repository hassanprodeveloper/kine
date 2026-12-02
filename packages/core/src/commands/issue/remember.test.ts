// DL-100 (2), (3) (S21-T03): the hook after take.analyzeIssue and issue.remember propose lessons from recurring issues.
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

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-analyze-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(script: ScriptStep[]) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script });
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
    INSERT INTO card (id,node_id,kind) VALUES ('ci','n1','studio');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('l1','sb1','Day','day');
    UPDATE card SET look_id = 'l1' WHERE id = 'ci';
    INSERT INTO asset (id,kind,role,rel_path,state,origin,mime,created_at) VALUES ('ai','image','take','studio/a.png','ready','generated','image/png',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('t1','ci',1,'standard','img','{}','ready','ai',1);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('t2','ci',2,'standard','img','{}','ready','ai',2);
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,output_asset_id,created_at) VALUES ('t3','ci',3,'standard','img','{}','ready','ai',3);
  `);
  const report = (id: string, takeId: string) =>
    sql.prepare("INSERT INTO issue (id,take_id,card_kind,model_id,subject_ids_json,source,note,created_at) VALUES (?,?,'studio','m','[]','user','six fingers',1)").run(id, takeId);
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), sql, backend, report };
}

type ScriptStep = { kind: 'ok'; output: unknown };
const I = (n: number) => `01JZZZZZZZZZZZZZZZZZZZZZ0${n}`;
const analysis = (likelyCause: string) => ({ kind: 'ok' as const, output: { issues: [{ category: 'anatomy_artifact', severity: 'high', description: 'Six fingers.', fixInstruction: 'Show five fingers.', likelyCause }], summary: 's' } });
const proposal = (o: unknown) => ({ kind: 'ok' as const, output: o });
const lessons = (r: Awaited<ReturnType<typeof boot>>) => r.sql.prepare('SELECT * FROM lesson').all() as Record<string, unknown>[];

describe('lesson proposal from recurring issues', () => {
  it('registers issue.remember on the project stream', () => {
    expect(discoverCommands().get('issue.remember')?.stream).toBe('project');
  });

  it('one issue → no lesson and no propose call', async () => {
    const r = await boot([analysis('prompt')]);
    r.report(I(1), 't1');
    await r.call('take.analyzeIssue', { issueId: I(1) });
    expect(lessons(r)).toEqual([]);
    expect(r.backend.calls).toHaveLength(1);
  });

  it('two takes, same look and category → one proposed lesson; a third → evidence 3, still one lesson', async () => {
    const r = await boot([
      analysis('prompt'), analysis('model_limit'), proposal({ lesson: 'Show exactly five fingers on every hand.' }),
      analysis('prompt'), proposal({ lessonId: 'x', lesson: null }),
    ]);
    r.report(I(1), 't1'); r.report(I(2), 't2'); r.report(I(3), 't3');
    await r.call('take.analyzeIssue', { issueId: I(1) });
    expect(lessons(r)).toEqual([]);
    await r.call('take.analyzeIssue', { issueId: I(2) });
    const first = lessons(r);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ status: 'proposed', category: 'anatomy_artifact', scope_kind: 'look', scope_id: 'l1', evidence_count: 2, text: 'Show exactly five fingers on every hand.' });
    await r.call('take.analyzeIssue', { issueId: I(3) });
    const after = lessons(r);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: first[0]!.id, evidence_count: 3, text: 'Show exactly five fingers on every hand.' });
    const linked = r.sql.prepare('SELECT lesson_id FROM issue ORDER BY id').all() as { lesson_id: string | null }[];
    expect(linked.map((x) => x.lesson_id)).toEqual([first[0]!.id, first[0]!.id, first[0]!.id]);
    expect(r.backend.calls[4]!.req!.user).toContain(`Existing lesson (id ${String(first[0]!.id)}): Show exactly five fingers`);
  });

  it('a merged sentence replaces the text of the existing lesson', async () => {
    const r = await boot([analysis('prompt'), analysis('prompt'), proposal({ lesson: 'Show five fingers.' }), analysis('prompt'), proposal({ lesson: 'Show five fingers and keep hands in frame.' })]);
    r.report(I(1), 't1'); r.report(I(2), 't2'); r.report(I(3), 't3');
    for (const n of [1, 2, 3]) await r.call('take.analyzeIssue', { issueId: I(n) });
    const rows = lessons(r);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ evidence_count: 3, text: 'Show five fingers and keep hands in frame.' });
  });

  it('two random issues → nothing', async () => {
    const r = await boot([analysis('random'), analysis('random')]);
    r.report(I(1), 't1'); r.report(I(2), 't2');
    await r.call('take.analyzeIssue', { issueId: I(1) });
    await r.call('take.analyzeIssue', { issueId: I(2) });
    expect(lessons(r)).toEqual([]);
    expect(r.backend.calls).toHaveLength(2);
  });

  it('Remember → a proposed lesson at once, linked to the issue; an unanalysed or unknown issue is refused', async () => {
    const r = await boot([analysis('random'), proposal({ lesson: 'Keep hands simple.' })]);
    r.report(I(1), 't1'); r.report(I(2), 't2');
    expect((await r.call('issue.remember', { issueId: I(2) })).ok).toBe(false);
    await r.call('take.analyzeIssue', { issueId: I(1) });
    expect(lessons(r)).toEqual([]);
    const res = await r.call('issue.remember', { issueId: I(1) });
    expect(res.ok).toBe(true);
    const rows = lessons(r);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'proposed', evidence_count: 1, text: 'Keep hands simple.' });
    expect((res as Extract<Result, { ok: true }>).data).toEqual({ lessonId: rows[0]!.id });
    expect(r.sql.prepare('SELECT lesson_id FROM issue WHERE id = ?').get(I(1))).toEqual({ lesson_id: rows[0]!.id });
    expect((await r.call('issue.remember', { issueId: '01JZZZZZZZZZZZZZZZZZZZZZZ9' })).ok).toBe(false);
  });
});
