// Tracker.hold / Tracker.track (Task 1.33, Q-1-110): re-hold an unknown attempt's slot, put a matched job on the wheel.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../app/app-db.module';
import catalogModule from '../catalog.module';
import { createEngine, type Engine } from '../engine';
import type { HostPorts, Timers, Transport } from '../host/ports';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import { manifest } from '../providers/byteplus/models/seedance-2-5';
import type { ModelAdapter } from '../providers/types';
import { createDownloader } from '../storage/download';
import { createTracker, type Tracker } from './tracker.module';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
const SLOT = 'byteplus|seedance-2.5';
let dir: string;
const engines: Engine[] = [];
const trackers: Tracker[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-trk-'))));
afterEach(async () => {
  for (const t of trackers.splice(0)) t.stop();
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function rig() {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 1_000_000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (type: string, payload: unknown, stream: string) => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind: 'command', id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, sentAt: 1 }));
    return id;
  };
  const wait = async (id: string): Promise<Result> => {
    for (let i = 0; i < 200; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error('no result');
  };
  const created = ((await wait(send('project.create', { name: 'Trk' }, 'app'))) as Extract<Result, { ok: true }>).data as { id: string };
  await wait(send('project.open', { id: created.id }, 'app'));
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shot','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  });
  const tracker = createTracker({
    now: () => 1_000_000,
    random: () => 0.5,
    timers,
    projects,
    catalog: { get: (id) => (id === manifest.id ? manifest : undefined) },
    adapterFor: () => ({ getStatus: async () => new Map() }) as unknown as ModelAdapter,
    settings: { get: () => ({}) as never, set: () => undefined },
    downloader: createDownloader(),
  });
  trackers.push(tracker);
  tracker.attach(open);
  let n = 0;
  const seed = (state: string, o: { jobId?: string | null; submittedAt?: number | null } = {}) => {
    const takeId = ulid();
    const attemptId = ulid();
    n++;
    const request = { prompt: 'p', durationSec: 5, settings: { resolution: '720p' }, relPath: `scenes/x/T0${n}.mp4` };
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard','seedance-2.5','byteplus',?,?,1)").run(takeId, n, JSON.stringify(request), state);
      tx.sqlite.prepare('INSERT INTO attempt (id,take_id,number,trigger,state,created_at,submitted_at) VALUES (?,?,1,?,?,1,?)').run(attemptId, takeId, 'user', state, o.submittedAt ?? null);
      if (o.jobId !== undefined) tx.sqlite.prepare('INSERT INTO job (id,attempt_id,provider,model_id,idem_key,mode,submit_started_at,provider_job_id) VALUES (?,?,?,?,?,?,?,?)').run(ulid(), attemptId, 'byteplus', 'seedance-2.5', ulid(), 'async', 900_000, o.jobId);
    });
    return attemptId;
  };
  return { open, tracker, seed };
}

describe('Tracker.hold', () => {
  it('re-holds an unknown attempt slot once, release frees it, bad ids hold nothing', async () => {
    const r = await rig();
    const id = r.seed('unknown', { jobId: null });
    expect(r.tracker.hold(r.open.id, id)).toBe(true);
    expect(r.tracker.hold(r.open.id, id)).toBe(true); // idempotent
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
    r.tracker.release(id);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
    expect(r.tracker.hold(r.open.id, ulid())).toBe(false);
    expect(r.tracker.hold(ulid(), id)).toBe(false);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
  });
});

describe('Tracker.track', () => {
  it('puts a generating job on the wheel and holds its slot; a second call is a no-op', async () => {
    const r = await rig();
    const id = r.seed('generating', { jobId: 'cgt-1', submittedAt: 900_000 });
    expect(r.tracker.track(r.open.id, id)).toBe(true);
    expect(r.tracker.stats()).toMatchObject({ polling: 1 });
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
    expect(r.tracker.track(r.open.id, id)).toBe(false);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
  });

  it('keeps the slot an unknown attempt already held (no double hold)', async () => {
    const r = await rig();
    const id = r.seed('generating', { jobId: 'cgt-2', submittedAt: 900_000 });
    r.tracker.hold(r.open.id, id);
    expect(r.tracker.track(r.open.id, id)).toBe(true);
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(1);
  });

  it('returns false and holds nothing when the job row is incomplete or the project is unknown', async () => {
    const r = await rig();
    expect(r.tracker.track(r.open.id, r.seed('generating', { jobId: null, submittedAt: 900_000 }))).toBe(false);
    expect(r.tracker.track(r.open.id, r.seed('generating'))).toBe(false);
    expect(r.tracker.track(ulid(), ulid())).toBe(false);
    expect(r.tracker.stats()).toMatchObject({ polling: 0 });
    expect(r.tracker.stats().slotsInUse(SLOT)).toBe(0);
  });
});
