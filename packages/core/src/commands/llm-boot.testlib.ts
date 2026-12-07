// Shared boot for the V14-T10 command tests: engine with the fake LLM backend and one shot with a video card.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { createFakeBackend } from '../llm/backends/fake';
import { createStepRunner } from '../llm/runner';
import { discoverSteps } from '../llm/steps/registry';
import { writeGuide } from '../film/guide';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';

export const SHOT_ID = '01JZZZZZZZZZZZZZZZZZZZZZS1';
export const TAKE_ID = '01JZZZZZZZZZZZZZZZZZZZZZT1';
export type Result = Extract<Envelope, { kind: 'result' }>;
type Script = NonNullable<NonNullable<Parameters<typeof createFakeBackend>[0]>['script']>;
const migrations = resolve(__dirname, '../../../../migrations');
let dir = '';
const engines: Engine[] = [];
export const useTempDir = (prefix: string): void => {
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), prefix))));
  afterEach(async () => {
    for (const e of engines.splice(0)) await e.stop();
    rmSync(dir, { recursive: true, force: true });
  });
};

/** Seeds: node n1, scene s1, shot sh1 (spec `{}`, 5 s), video card cv, take t1 with a failed attempt carrying `failureCode`. */
export async function bootLlm(script: Script, failureCode: string | null) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  const backend = createFakeBackend({ script });
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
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
  const call = async (type: string, payload: unknown, stream: string, kind: 'command' | 'query' = 'command'): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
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
  writeGuide(open, '# Film guide\n\n## Visual style\n\nBlack-and-white noir.', 'user', 1);
  sql.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_roof');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZS1','s1','a','SH03',5,'seedance-2.5','{}','{"subjectAction":"A fox runs"}');
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('cv','n1','shot_video','01JZZZZZZZZZZZZZZZZZZZZZS1');
    INSERT INTO take (id,card_id,number,kind,model_id,request_json,status,created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZT1','cv',1,'standard','seedance-2.5','{"prompt":"a fox"}','failed',1);
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('sb1','character','Ana','ana','n1');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('l1','sb1','Day','day');
    INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZS1','sb1','l1');
  `);
  if (failureCode !== null) {
    const err = JSON.stringify({ code: failureCode, message: 'rejected', retryable: false, at: 1 });
    sql.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,error_json,created_at) VALUES ('a1','01JZZZZZZZZZZZZZZZZZZZZZT1',1,'user','failed',?,1)").run(err);
  }
  const counts = () => ({
    takes: (sql.prepare('SELECT COUNT(*) n FROM take').get() as { n: number }).n,
    attempts: (sql.prepare('SELECT COUNT(*) n FROM attempt').get() as { n: number }).n,
    jobs: (sql.prepare('SELECT COUNT(*) n FROM job').get() as { n: number }).n,
  });
  return { call: (t: string, p: unknown) => call(t, p, `project:${created.id}`), query: (t: string, p: unknown) => call(t, p, `project:${created.id}`, 'query'), sql, backend, counts };
}
