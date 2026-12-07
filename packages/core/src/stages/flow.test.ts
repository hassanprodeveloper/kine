// Stage ledger flow (V2-T12, ST-03/04/05): real commands only; the ledger is written by the commands themselves.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import { syncShotStageEngine } from './shot-stage';
import { fakeCredentials } from '../../test/fake-credentials';
import type { OpenProject, ProjectService } from '../project/service';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-flow-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  query<T>(type: string, payload: unknown): Promise<T>;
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
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => { projects = c.get('projects'); c.provide('credentials', fakeCredentials() as never); } });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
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
    async query<T>(type: string, payload: unknown) {
      const r = await call('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code}`);
      return r.data as T;
    },
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}



const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const count = (r: Rig, t: string) => (rows(r, `SELECT COUNT(*) AS n FROM ${t}`)[0]!['n'] as number);
const stat = (r: Rig, type: string, id: string, stage: string) =>
  rows(r, 'SELECT status, reason, reopen_count AS c, reopened_at AS at FROM stage_record WHERE subject_type = ? AND subject_id = ? AND stage = ?', type, id, stage)[0];
type Next = { next: { command: string; scope: { id: string }; blockedBy?: unknown }[] };

it('commands write the stage ledger: script to reopen to re-approve', async () => {
  const r = await boot();
  const pid = r.projectId;
  const { versionId } = await r.ok<{ versionId: string }>('script.paste', { text: 'INT. ROOM - DAY\nA man waits.' });
  expect(stat(r, 'project', pid, 'script')?.['status']).toBe('draft');
  await r.ok('script.approve', { versionId });
  expect(stat(r, 'project', pid, 'script')?.['status']).toBe('confirmed');
  const stages = await r.query<{ stages: { stage: string; status: string }[] }>('project.stages', {});
  expect(stages.stages.find((s) => s.stage === 'script')?.status).toBe('confirmed');
  expect((await r.query<Next>('project.next', {})).next.map((n) => n.command)).not.toContain('script.approve');

  const { id } = await r.ok<{ id: string }>('scene.create', { slugline: 'INT. ROOM - DAY' });
  expect(stat(r, 'scene', id, 'scene')?.['status']).toBe('draft');
  expect(stat(r, 'project', pid, 'scenes')?.['status']).toBe('draft');
  await r.ok('scene.approve', { sceneId: id });
  expect(stat(r, 'scene', id, 'scene')?.['status']).toBe('confirmed');
  expect(stat(r, 'project', pid, 'scenes')?.['status']).toBe('confirmed');

  await r.ok('scene.generateVideos', { sceneId: id });
  const { shotId } = await r.ok<{ shotId: string }>('shot.create', { sceneId: id, prompt: 'A', durationSec: 4 });
  expect(stat(r, 'shot', shotId, 'shot')?.['status']).toBe('draft');

  const before = ['take', 'attempt', 'job', 'llm_run'].map((t) => count(r, t));
  const seq = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
  await r.ok('scene.reopen', { sceneId: id });
  expect(stat(r, 'scene', id, 'scene')).toMatchObject({ status: 'draft', c: 1 });
  expect(stat(r, 'scene', id, 'scene')?.['at']).not.toBeNull();
  expect(stat(r, 'shot', shotId, 'shot')).toMatchObject({ status: 'needs_review', reason: 'reopened' });
  const types = rows(r, 'SELECT type FROM event WHERE seq > ? ORDER BY seq', seq).map((e) => e['type']);
  expect(types.indexOf('scene.reopened')).toBeGreaterThanOrEqual(0);
  expect(types.indexOf('stage.updated')).toBeGreaterThan(types.indexOf('scene.reopened'));
  expect(types).not.toContain('stage.invalidated');

  expect((await r.ok<{ outcome: string }>('scene.approve', { sceneId: id })).outcome).toBe('approved');
  expect(stat(r, 'scene', id, 'scene')?.['status']).toBe('confirmed');
  const gd = (await r.query<Next>('project.next', {})).next.find((n) => n.command === 'shots.generateDrafts' && n.scope.id === id);
  expect(gd).toBeDefined();
  expect(gd?.blockedBy).toBeUndefined();
  expect(['take', 'attempt', 'job', 'llm_run'].map((t) => count(r, t))).toEqual(before);

  await r.ok('scene.reopen', { sceneId: id });
  await r.ok('scene.approve', { sceneId: id });
  expect(stat(r, 'scene', id, 'scene')?.['c']).toBe(2); // a scene created after migration 0011 counts its reopens
});

it('regenerating a needs_review shot moves it to generating; await.stage resolves awaiting_confirmation (ST-05, ST-08)', async () => {
  const r = await boot();
  await r.ok('script.paste', { text: 'INT. ROOM - DAY\nA man waits.' });
  const { id } = await r.ok<{ id: string }>('scene.create', { slugline: 'INT. ROOM - DAY' });
  await r.ok('scene.approve', { sceneId: id });
  await r.ok('scene.generateVideos', { sceneId: id });
  const { shotId, cardId } = await r.ok<{ shotId: string; cardId: string }>('shot.create', { sceneId: id, prompt: 'A', durationSec: 4 });
  await r.ok('scene.reopen', { sceneId: id });
  expect(stat(r, 'shot', shotId, 'shot')).toMatchObject({ status: 'needs_review', reason: 'reopened' });
  await r.ok('scene.approve', { sceneId: id });
  expect(stat(r, 'shot', shotId, 'shot')?.['status']).toBe('needs_review'); // approving the scene leaves the shot as is

  await r.ok('card.generate', { cardId });
  expect(stat(r, 'shot', shotId, 'shot')).toMatchObject({ status: 'generating', reason: null });

  // The fake take finishes: the tracker's write path is covered in submitter/download tests; here the same call the engine makes.
  const takeId = rows(r, 'SELECT id FROM take WHERE card_id = ?', cardId)[0]!['id'] as string;
  r.open.tx((tx) => {
    tx.sqlite.prepare("UPDATE take SET status = 'ready' WHERE id = ?").run(takeId);
    syncShotStageEngine(tx, r.open, 6000, takeId);
  });
  expect(stat(r, 'shot', shotId, 'shot')?.['status']).toBe('awaiting_confirmation');
  const res = await r.query<{ status: string }>('await.stage', { subject: { type: 'shot', id: shotId }, stage: 'shot', timeoutMs: 50 });
  expect(res.status).toBe('awaiting_confirmation');
});
