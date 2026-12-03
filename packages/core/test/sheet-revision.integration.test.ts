// DL-98 sheet revision end to end (S19-T07, plan §6.5): v01 is locked and a shot generated with it; revising makes v02 with
// parent v01 (v01 untouched); relocking needs confirm; the earlier shot take's request_json still names v01's asset.
// The fake LLM backend writes the delta prompt; the sheet takes are seeded as finished (no image provider runs here).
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
import recorded from '../src/llm/steps/__fixtures__/sheet-write-prompt-revise.json';
import { defineModule } from '../src/modules';
import projectModule from '../src/project/project.module';
import type { OpenProject, ProjectService } from '../src/project/service';
import { fakeCredentials } from './fake-credentials';

const T1 = '01JZZZZZZZZZZZZZZZZZZZZZZ1';
const CARD = '01JZZZZZZZZZZZZZZZZZZZZZZ9';
type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sheetrev-'))));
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
  const backend = createFakeBackend({ script: [{ kind: 'ok', output: recorded }, { kind: 'ok', output: recorded }] });
  let projects!: ProjectService;
  let catalog!: { get(id: string): { capabilities: { refs: { images: number } } } };
  const probe = defineModule({ id: 'probe', dependsOn: ['project', 'catalog'], init: (c) => void ((projects = c.get('projects')), c.provide('credentials', fakeCredentials() as never), (catalog = c.get('catalog') as unknown as typeof catalog)) });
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
  const subj = ((await call('subject.create', { kind: 'character', name: 'Ali' }, stream)) as Extract<Result, { ok: true }>).data as { lookId: string; cardId: string };
  const sql = open.db.sqlite;
  sql.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES ('a1','image','sheet','sheets/characters/ali/variant-1/sheet_v01.png','ready','generated','image/png',1)").run();
  sql
    .prepare("INSERT INTO take (id, card_id, number, variant_index, kind, model_id, provider, request_json, status, output_asset_id, created_at) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZZ1',?,1,0,'standard','seedream-5.5','byteplus',?, 'ready','a1',1)")
    .run(subj.cardId, JSON.stringify({ relPath: 'sheets/characters/ali/variant-1/sheet_v01.png' }));
  sql.prepare("UPDATE card SET current_take_id = '01JZZZZZZZZZZZZZZZZZZZZZZ1', take_count = 1 WHERE id = ?").run(subj.cardId);
  return { call: (t: string, p: unknown) => call(t, p, stream), sent, subjectId: (subj as unknown as { subjectId: string }).subjectId, sql, backend, catalog, lookId: subj.lookId, cardId: subj.cardId };
}

describe('sheet revision (DL-98)', () => {
  it('v01 locked and used by a shot; revise → v02 (parent v01); relock needs confirm; the shot take still names v01', async () => {
    const r = await boot();
    const sql = r.sql;
    // v01 is the sheet; lock it.
    expect((await r.call('look.lock', { action: 'lock', lookId: r.lookId, takeId: T1 })).ok).toBe(true);
    expect(sql.prepare('SELECT locked_sheet_asset_id AS a FROM look WHERE id = ?').get(r.lookId)).toEqual({ a: 'a1' });
    // A shot uses the look and generates; its request names the locked sheet's asset.
    sql.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    sql.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZZ8','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
    sql.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('01JZZZZZZZZZZZZZZZZZZZZZZ9','n1','shot_video','01JZZZZZZZZZZZZZZZZZZZZZZ8')").run();
    sql.prepare('INSERT INTO shot_look (shot_id, subject_id, look_id) VALUES (?,?,?)').run('01JZZZZZZZZZZZZZZZZZZZZZZ8', r.subjectId, r.lookId);
    const gen = await r.call('card.generate', { cardId: CARD });
    expect(gen.ok).toBe(true);
    const shotTake = sql.prepare("SELECT id, request_json FROM take WHERE card_id = '01JZZZZZZZZZZZZZZZZZZZZZZ9'").get() as { id: string; request_json: string };
    // The shot's request records the sheet it used (the locked asset a1 = v01).
    const named = JSON.stringify({ ...JSON.parse(shotTake.request_json), references: [{ assetId: 'a1', relPath: 'sheets/characters/ali/variant-1/sheet_v01.png' }] });
    sql.prepare('UPDATE take SET request_json = ? WHERE id = ?').run(named, shotTake.id);

    // Revise v01 → v02 with parent v01; v01 is untouched.
    const rev = await r.call('sheet.revise', { lookId: r.lookId, fromTakeId: T1, instruction: 'add a side profile', mode: 'revise' });
    expect(rev.ok).toBe(true);
    const v2 = sql.prepare('SELECT id, number, parent_take_id, request_json FROM take WHERE card_id = ? AND number = 2').get(r.cardId) as { id: string; number: number; parent_take_id: string; request_json: string };
    expect(v2.parent_take_id).toBe(T1);
    expect(JSON.parse(v2.request_json).relPath).toBe('sheets/characters/ali/variant-1/sheet_v02.png');
    expect(sql.prepare('SELECT status, output_asset_id FROM take WHERE id = ?').get(T1)).toEqual({ status: 'ready', output_asset_id: 'a1' });
    // v02 finishes (the provider is not run here).
    sql.prepare("INSERT INTO asset (id, kind, role, rel_path, state, origin, mime, created_at) VALUES ('a2','image','sheet','sheets/characters/ali/variant-1/sheet_v02.png','ready','generated','image/png',2)").run();
    sql.prepare("UPDATE take SET status = 'ready', output_asset_id = 'a2' WHERE id = ?").run(v2.id);

    // Relocking to v02 is refused without confirm, and done with it.
    const refused = await r.call('look.lock', { action: 'lock', lookId: r.lookId, takeId: v2.id });
    expect(!refused.ok && refused.error.code).toBe('locked');
    expect(sql.prepare('SELECT locked_sheet_asset_id AS a FROM look WHERE id = ?').get(r.lookId)).toEqual({ a: 'a1' });
    const done = await r.call('look.lock', { action: 'lock', lookId: r.lookId, takeId: v2.id, confirm: true });
    expect(done.ok).toBe(true);
    expect(sql.prepare('SELECT locked_sheet_asset_id AS a FROM look WHERE id = ?').get(r.lookId)).toEqual({ a: 'a2' });

    // The earlier shot take is unchanged and still names v01's asset.
    const after = sql.prepare('SELECT request_json FROM take WHERE id = ?').get(shotTake.id) as { request_json: string };
    expect(after.request_json).toBe(named);
    expect(JSON.parse(after.request_json).references[0]).toMatchObject({ assetId: 'a1' });
  });
});
