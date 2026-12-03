// take.finalize / shots.finalizeApproved (W25, A-8): final take of an approved draft; selected when ready; fake provider payload.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-gen-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  seed(over?: { modelId?: string | null; settings?: object; prompt?: string | null; duration?: number }): { cardId: string; shotId: string };
}

async function boot(name = 'Gen'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 });
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (await call('command', 'project.create', { name }, 'app') as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
    seed(over = {}) {
      const ids = { cardId: ulid(), shotId: ulid() };
      open.tx((tx) => {
        tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('01HZZZZZZZZZZZZZZZZZZZZZZ1','shots','scene:s1','shot:x','ready','none',1,1)").run();
        tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
        tx.sqlite
          .prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(ids.shotId, 's1', 'a', 'SH03', over.duration ?? 5, over.modelId === undefined ? 'seedance-2.5' : over.modelId, JSON.stringify(over.settings ?? {}), '{}', over.prompt === undefined ? 'A fox runs' : over.prompt);
        tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'01HZZZZZZZZZZZZZZZZZZZZZZ1','shot_video',?)").run(ids.cardId, ids.shotId);
      });
      return ids;
    },
  };
}

import { selectFinalOnReady } from '../../domain/finalize';

const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
/** An approved, selected ready draft with a submitted provider task. */
function approvedDraft(r: Rig, over: { settings?: object } = {}) {
  const { cardId, shotId } = r.seed(over);
  const takeId = ulid();
  r.open.tx((tx) => {
    tx.sqlite
      .prepare("INSERT INTO take (id,card_id,number,kind,model_id,provider,request_json,status,approved_at,created_at) VALUES (?,?,1,'draft','seedance-2.5','byteplus',?,'ready',1,1)")
      .run(takeId, cardId, JSON.stringify({ prompt: 'A fox runs', settings: { resolution: '480p', draft: true } }));
    const a = ulid();
    tx.sqlite.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,'user','ready',1)").run(a, takeId);
    tx.sqlite.prepare("INSERT INTO job (id,attempt_id,provider,model_id,idem_key,provider_job_id,mode,submit_started_at) VALUES (?,?,'byteplus','seedance-2.5',?,'cgt-draft-1','async',1)").run(ulid(), a, ulid());
    tx.sqlite.prepare('UPDATE card SET selected_take_id = ?, take_count = 1 WHERE id = ?').run(takeId, cardId);
    tx.sqlite.prepare("UPDATE shot SET status = 'approved', approved_at = 1 WHERE id = ?").run(shotId);
  });
  return { cardId, shotId, takeId };
}

describe('take.finalize', () => {
  it('is registered with schemas', () => {
    expect(discoverCommands().get('take.finalize')?.stream).toBe('project');
    expect(discoverCommands().get('shots.finalizeApproved')?.stream).toBe('project');
    expect(commandSchemas['take.finalize']).toBeDefined();
    expect(commandSchemas['shots.finalizeApproved']).toBeDefined();
  });

  it('creates a waiting final take with the draft as parent and the draft task id', async () => {
    const r = await boot();
    const d = approvedDraft(r);
    const res = await r.ok<{ takeId: string; outcome: string }>('take.finalize', { takeId: d.takeId });
    expect(res).toMatchObject({ draftTakeId: d.takeId, cardId: d.cardId, outcome: 'submitted' });
    const t = rows(r, 'SELECT kind, parent_take_id, status, request_json FROM take WHERE id = ?', res.takeId)[0]!;
    expect(t).toMatchObject({ kind: 'final', parent_take_id: d.takeId, status: 'waiting' });
    expect(JSON.parse(t['request_json'] as string).settings).toEqual({ resolution: '1080p', draft_task_id: 'cgt-draft-1' });
    expect(rows(r, "SELECT state FROM attempt WHERE take_id = ?", res.takeId)[0]).toEqual({ state: 'waiting' });
    // The draft stays the selected take until the final is ready.
    expect(rows(r, 'SELECT selected_take_id FROM card WHERE id = ?', d.cardId)[0]).toEqual({ selected_take_id: d.takeId });
  });

  it('refuses a draft past job.provider_expires_at as result_expired and creates no take (04 §6)', async () => {
    const r = await boot();
    const d = approvedDraft(r);
    r.open.tx((tx) => tx.sqlite.prepare('UPDATE job SET provider_expires_at = 1').run());
    const res = await r.call('take.finalize', { takeId: d.takeId });
    expect(res.ok).toBe(false);
    expect(JSON.stringify(res)).toContain('result_expired');
    expect(rows(r, "SELECT id FROM take WHERE kind = 'final'")).toEqual([]);
  });

  it('answers already_finalizing on a repeat and refuses bad targets', async () => {
    const r = await boot();
    const d = approvedDraft(r);
    const first = await r.ok<{ takeId: string }>('take.finalize', { takeId: d.takeId });
    expect(await r.ok('take.finalize', { takeId: d.takeId })).toMatchObject({ takeId: first.takeId, outcome: 'already_finalizing' });
    expect((await r.call('take.finalize', { takeId: d.takeId, resolution: '720p' })).ok).toBe(true); // repeat wins before validation
    const r2 = await boot('Two');
    const d2 = approvedDraft(r2);
    expect((await r2.call('take.finalize', { takeId: d2.takeId, resolution: '720p' })).ok).toBe(false);
    expect((await r2.call('take.finalize', { takeId: ulid() })).ok).toBe(false);
    r2.open.tx((tx) => tx.sqlite.prepare("UPDATE shot SET status = 'in_review' WHERE id = ?").run(d2.shotId));
    expect((await r2.call('take.finalize', { takeId: d2.takeId })).ok).toBe(false);
  });

  it('shots.finalizeApproved finalizes only approved cards with a ready selected draft', async () => {
    const r = await boot();
    const d = approvedDraft(r);
    const res = await r.ok<{ submitted: { cardId: string; takeId: string }[] }>('shots.finalizeApproved', { shotsNodeId: '01HZZZZZZZZZZZZZZZZZZZZZZ1' });
    expect(res.submitted).toHaveLength(1);
    expect(res.submitted[0]!.cardId).toBe(d.cardId);
    expect((await r.ok<{ submitted: unknown[] }>('shots.finalizeApproved', { shotsNodeId: '01HZZZZZZZZZZZZZZZZZZZZZZ1' })).submitted).toEqual([]);
    expect((await r.call('shots.finalizeApproved', { shotsNodeId: ulid() })).ok).toBe(false);
  });

  it('a ready final take becomes the selected take and the shot stays approved (quality label: final)', async () => {
    const r = await boot();
    const d = approvedDraft(r);
    const { takeId } = await r.ok<{ takeId: string }>('take.finalize', { takeId: d.takeId });
    r.open.tx((tx) => {
      tx.sqlite.prepare("UPDATE take SET status = 'ready' WHERE id = ?").run(takeId);
      selectFinalOnReady(tx.sqlite, r.open.events, takeId, 9);
    });
    expect(rows(r, 'SELECT t.kind FROM card c JOIN take t ON t.id = c.selected_take_id WHERE c.id = ?', d.cardId)[0]).toEqual({ kind: 'final' });
    expect(rows(r, 'SELECT status FROM shot WHERE id = ?', d.shotId)[0]).toEqual({ status: 'approved' });
    expect(rows(r, 'SELECT id FROM take WHERE card_id = ? AND approved_at IS NOT NULL', d.cardId)).toEqual([{ id: takeId }]);
  });
});
