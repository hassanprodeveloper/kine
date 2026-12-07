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
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { resumeAttempts } from './resume';
import * as projectResume from '../project/resume';
import * as sceneResume from './resume';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-resume-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 9000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const call = async (type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    for (let i = 0; i < 200; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('project.create', { name: 'Res' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','root','k','ready','none',1,1)").run());
  // Scenes are inserted out of order on purpose: script order is `order_key`, not insertion.
  for (const [i, key] of [[3, 'c'], [1, 'a'], [2, 'b']] as const) {
    open.tx((tx) => {
      tx.sqlite.prepare('INSERT INTO scene (id,order_key,folder_name) VALUES (?,?,?)').run(`s${i}`, key, `S${i}`);
      tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,'a','SH',5,'{}')").run(`sh${i}`, `s${i}`);
      tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES (?,'n1','shot_video',?)").run(`c${i}`, `sh${i}`);
    });
  }
  let n = 0;
  const seed = (scene: number, state: string, o: { reason?: string; provider?: string } = {}) => {
    const takeId = `t${++n}`;
    const id = `a${n}`;
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,provider,request_json,status,created_at) VALUES (?,?,?,0,'standard',?, '{}',?,?)").run(takeId, `c${scene}`, n, o.provider ?? 'byteplus', state, n);
      tx.sqlite.prepare('INSERT INTO attempt (id,take_id,number,trigger,state,pause_reason,created_at) VALUES (?,?,1,\'user\',?,?,?)').run(id, takeId, state, o.reason ?? null, n);
    });
    return id;
  };
  const events: string[] = [];
  open.events.on('attempt.updated', (e) => void events.push(e.entityId));
  const states = () => Object.fromEntries((open.db.sqlite.prepare('SELECT id, state, pause_reason AS r FROM attempt').all() as { id: string; state: string; r: string | null }[]).map((r) => [r.id, `${r.state}/${r.r}`]));
  return { open, seed, events, states, now: 9000 };
}

describe('resume', () => {
  it('resumes paused and waiting attempts in script order and leaves ready and approved work alone', async () => {
    const r = await boot();
    const p3 = r.seed(3, 'paused', { reason: 'offline' });
    const w1 = r.seed(1, 'waiting', { reason: 'provider_paused' });
    const p2 = r.seed(2, 'paused', { reason: 'disk_full' });
    const ready = r.seed(1, 'ready');
    const running = r.seed(2, 'waiting'); // already queued: nothing to restart
    expect(resumeAttempts(r.open, r.now, () => false)).toBe(3);
    expect(r.events).toEqual([w1, p2, p3]);
    expect(r.states()).toMatchObject({ [w1]: 'waiting/null', [p2]: 'waiting/null', [p3]: 'waiting/null', [ready]: 'ready/null', [running]: 'waiting/null' });
  });

  it('keeps attempts of a still-paused provider waiting with the same reason', async () => {
    const r = await boot();
    const held = r.seed(1, 'waiting', { reason: 'provider_paused', provider: 'pa' });
    const free = r.seed(1, 'paused', { reason: 'offline', provider: 'pb' });
    expect(resumeAttempts(r.open, r.now, (p) => p === 'pa')).toBe(1);
    expect(r.states()).toMatchObject({ [held]: 'waiting/provider_paused', [free]: 'waiting/null' });
  });

  it('a scene resume touches only that scene', async () => {
    const r = await boot();
    const a1 = r.seed(1, 'paused', { reason: 'offline' });
    const a2 = r.seed(2, 'paused', { reason: 'offline' });
    expect(resumeAttempts(r.open, r.now, () => false, 's2')).toBe(1);
    expect(r.states()).toMatchObject({ [a1]: 'paused/offline', [a2]: 'waiting/null' });
  });

  it('both commands export meta and the registered handlers answer {resumed}', async () => {
    const r = await boot();
    r.seed(1, 'paused', { reason: 'offline' });
    expect(sceneResume.meta.spend).toBe('none');
    const engine = { get: (k: string) => (k === 'projects' ? { current: () => r.open } : undefined), has: () => false } as never;
    const ctx = { client: { id: 'c', permissions: ['*'] }, now: 9000, engine, projectId: r.open.id };
    expect(await projectResume.command.handle(ctx, { projectId: r.open.id })).toEqual({ resumed: 1 });
    expect(await sceneResume.command.handle(ctx, { sceneId: 's1' })).toEqual({ resumed: 0 });
  });
});
