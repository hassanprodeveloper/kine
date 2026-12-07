// attempt.retry / attempt.confirmUnknown (Task 1.33; 03 §3, 04 §3, 07 "Unknown submits").
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope, type Event } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import { kineError } from '../../errors';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import type { ModelAdapter, ProviderStatus, ReconcileCandidate } from '../../providers/types';
import type { Tracker } from '../../tracker/tracker.module';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-att-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function boot(statuses: Record<string, ProviderStatus | Error> = {}, list?: ReconcileCandidate[]) {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = { onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)), post: (m) => void sent.push(m as Envelope), onReset: () => () => undefined };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 7000 }, timers, transport } as unknown as HostPorts;
  const tracker = { release: vi.fn(), track: vi.fn(() => true), hold: vi.fn(() => true) } as unknown as Tracker & { release: ReturnType<typeof vi.fn>; track: ReturnType<typeof vi.fn>; hold: ReturnType<typeof vi.fn> };
  const submit = vi.fn();
  const adapter = {
    submit,
    ...(list ? { listForReconcile: async () => list } : {}),
    getStatus: async (ids: string[]) => {
      const out = new Map<string, ProviderStatus>();
      for (const id of ids) {
        const s = statuses[id];
        if (s instanceof Error) throw s;
        if (s !== undefined) out.set(id, s);
      }
      return out;
    },
  } as unknown as ModelAdapter;
  const stubs = defineModule({
    id: 'stubs',
    init(c) {
      c.provide('tracker', tracker);
      c.provide('adapters', { for: (id) => (id === 'seedance-2.5' ? adapter : undefined), register: () => undefined, pollSettings: () => undefined });
    },
  });
  let projects!: ProjectService;
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe, stubs],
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
  const created = ((await call('project.create', { name: 'Att' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('project.open', { id: created.id }, 'app');
  const open: OpenProject = projects.current(created.id)!;
  open.tx((tx) => {
    tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','shot:x','ready','none',1,1)").run();
    tx.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S012_rooftop')").run();
    tx.sqlite.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,model_id,settings_json,spec_json,prompt_override) VALUES ('sh1','s1','a','SH03',5,'seedance-2.5','{}','{}','A fox runs')").run();
    tx.sqlite.prepare("INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','sh1')").run();
  });
  const events: Event[] = [];
  open.events.on('attempt.updated', (e) => void events.push(e));
  let n = 0;
  const seed = (state: string, o: { job?: boolean; jobId?: string | null } = {}) => {
    const takeId = ulid();
    const attemptId = ulid();
    n++;
    open.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at) VALUES (?,'c1',?,0,'standard','seedance-2.5','byteplus','{}',?,1)").run(takeId, n, state);
      tx.sqlite.prepare('INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES (?,?,1,?,?,1)').run(attemptId, takeId, 'user', state);
      if (o.job) tx.sqlite.prepare('INSERT INTO job (id,attempt_id,provider,model_id,idem_key,mode,submit_started_at,provider_job_id) VALUES (?,?,?,?,?,?,?,?)').run(ulid(), attemptId, 'byteplus', 'seedance-2.5', ulid(), 'async', 300, o.jobId ?? null);
    });
    return { takeId, attemptId };
  };
  const stream = `project:${created.id}`;
  return {
    open,
    seed,
    tracker,
    submit,
    events,
    call: (type: string, payload: unknown) => call(type, payload, stream),
    rows: (sql: string, ...a: unknown[]) => open.db.sqlite.prepare(sql).all(...a) as Record<string, unknown>[],
  };
}

describe('registration', () => {
  it('both commands are on the project stream with schemas', () => {
    for (const t of ['attempt.retry', 'attempt.confirmUnknown']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t]).toBeDefined();
    }
  });
});

describe('attempt.retry', () => {
  it('creates attempt n+1 on the same take (user trigger) and announces it', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('failed');
    const r = await b.call('attempt.retry', { attemptId, asIs: true });
    expect(r.ok).toBe(true);
    expect(b.rows('SELECT number, trigger, state, auto_retry_count FROM attempt WHERE take_id = ? ORDER BY number', takeId)).toEqual([
      { number: 1, trigger: 'user', state: 'failed', auto_retry_count: 0 },
      { number: 2, trigger: 'user', state: 'waiting', auto_retry_count: 0 },
    ]);
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('waiting');
    expect(b.events.at(-1)?.data).toMatchObject({ state: 'waiting', number: 2, take_id: takeId });
    expect(b.rows('SELECT COUNT(*) AS c FROM take')[0]!.c).toBe(1);
  });

  it('is unlimited: failed attempt 2 can be retried again', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('failed');
    await b.call('attempt.retry', { attemptId, asIs: true });
    b.open.tx((tx) => tx.sqlite.prepare("UPDATE attempt SET state = 'failed' WHERE take_id = ? AND number = 2").run(takeId));
    const second = b.rows('SELECT id FROM attempt WHERE take_id = ? AND number = 2', takeId)[0]!.id as string;
    expect((await b.call('attempt.retry', { attemptId: second, asIs: true })).ok).toBe(true);
    expect(b.rows('SELECT COUNT(*) AS c FROM attempt WHERE take_id = ?', takeId)[0]!.c).toBe(3);
  });

  it.each(['waiting', 'submitting', 'generating', 'downloading', 'ready', 'unknown', 'paused'])('rejects a %s attempt, creating nothing', async (state) => {
    const b = await boot();
    const { attemptId } = b.seed(state);
    const r = await b.call('attempt.retry', { attemptId, asIs: true });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe('invalid_request');
    expect(b.rows('SELECT COUNT(*) AS c FROM attempt')[0]!.c).toBe(1);
  });

  it('retries lost and cancelled attempts', async () => {
    const b = await boot();
    for (const s of ['lost', 'cancelled']) expect((await b.call('attempt.retry', { attemptId: b.seed(s).attemptId, asIs: true })).ok).toBe(true);
  });

  it('with `changes` makes a revised take (S20-T05); rejects a missing asIs, unknown ids and a superseded attempt', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('failed');
    const code = async (p: unknown) => {
      const r = await b.call('attempt.retry', p);
      return r.ok ? 'ok' : r.error.code;
    };
    expect(await code({ attemptId, changes: { prompt: 'x' } })).toBe('ok');
    const revised = b.rows("SELECT t.number, t.parent_take_id, t.request_json, t.status FROM take t WHERE t.parent_take_id IS NOT NULL");
    expect(revised).toHaveLength(1);
    expect(revised[0]).toMatchObject({ number: 2, parent_take_id: takeId, status: 'waiting' });
    expect(JSON.parse(revised[0]!['request_json'] as string).prompt).toBe('x');
    expect(await code({ attemptId })).toBe('invalid_request');
    expect(await code({ attemptId: ulid(), asIs: true })).toBe('invalid_request');
    expect(await code({ attemptId, asIs: true })).toBe('ok');
    expect(await code({ attemptId, asIs: true })).toBe('invalid_request'); // attempt 1 is no longer the latest
  });
});

describe('attempt.confirmUnknown', () => {
  const found: ProviderStatus = { state: 'running', raw: 'running' };

  it('match: verifies with one GET, goes generating with the job id, tracks it', async () => {
    const b = await boot({ 'cgt-9': found });
    const { attemptId, takeId } = b.seed('unknown', { job: true });
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'match', providerJobId: 'cgt-9' });
    expect(r.ok && r.data).toEqual({ attemptId, state: 'generating' });
    expect(b.rows('SELECT provider_job_id, terminal FROM job WHERE attempt_id = ?', attemptId)[0]).toEqual({ provider_job_id: 'cgt-9', terminal: 0 });
    expect(b.rows('SELECT state, error_json, submitted_at FROM attempt WHERE id = ?', attemptId)[0]).toEqual({ state: 'generating', error_json: null, submitted_at: 300 });
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('generating');
    expect(b.tracker.track).toHaveBeenCalledWith(b.open.id, attemptId);
  });

  it('match: rejects a missing id, an unknown task, a failing GET and a job owned by another card', async () => {
    const b = await boot({ 'cgt-owned': found, 'cgt-err': new Error('boom') });
    const { attemptId } = b.seed('unknown', { job: true });
    b.seed('generating', { job: true, jobId: 'cgt-owned' });
    const code = async (providerJobId?: string) => {
      const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'match', ...(providerJobId ? { providerJobId } : {}) });
      return r.ok ? 'ok' : r.error.code;
    };
    expect(await code()).toBe('invalid_request');
    expect(await code('cgt-nope')).toBe('invalid_request');
    expect(await code('cgt-err')).toBe('invalid_request');
    expect(await code('cgt-owned')).toBe('invalid_request');
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe('unknown');
    expect(b.tracker.track).not.toHaveBeenCalled();
  });

  it('match: a provider 404 message is surfaced as invalid_request', async () => {
    const b = await boot({ 'cgt-404': kineError('provider_error', 'task not found') });
    const { attemptId } = b.seed('unknown', { job: true });
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'match', providerJobId: 'cgt-404' });
    expect(!r.ok && r.error.message).toContain('task not found');
  });

  it('match: falls back to hold when track returns false, and fails visibly when neither works', async () => {
    const b = await boot({ 'cgt-9': found, 'cgt-10': found });
    b.tracker.track.mockReturnValue(false);
    const held = b.seed('unknown', { job: true });
    const ok = await b.call('attempt.confirmUnknown', { attemptId: held.attemptId, action: 'match', providerJobId: 'cgt-9' });
    expect(ok.ok).toBe(true);
    expect(b.tracker.hold).toHaveBeenCalledWith(b.open.id, held.attemptId);

    b.tracker.hold.mockReturnValue(false);
    const lost = b.seed('unknown', { job: true });
    const r = await b.call('attempt.confirmUnknown', { attemptId: lost.attemptId, action: 'match', providerJobId: 'cgt-10' });
    expect(!r.ok && r.error.code).toBe('invalid_request');
    expect(!r.ok && r.error.message).toContain('could not be tracked');
  });

  it('match: an unknown attempt without a job row is rejected and rolled back', async () => {
    const b = await boot({ 'cgt-9': found });
    const { attemptId } = b.seed('unknown');
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'match', providerJobId: 'cgt-9' });
    expect(!r.ok && r.error.code).toBe('invalid_request');
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe('unknown');
    expect(b.tracker.track).not.toHaveBeenCalled();
  });

  it('resubmit: same attempt back to waiting, job row gone, slot released', async () => {
    const b = await boot();
    const { attemptId, takeId } = b.seed('unknown', { job: true });
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'resubmit' });
    expect(r.ok && r.data).toEqual({ attemptId, state: 'waiting' });
    expect(b.rows('SELECT state, error_json FROM attempt WHERE id = ?', attemptId)[0]).toEqual({ state: 'waiting', error_json: null });
    expect(b.rows('SELECT COUNT(*) AS c FROM job WHERE attempt_id = ?', attemptId)[0]!.c).toBe(0);
    expect(b.rows('SELECT status FROM take WHERE id = ?', takeId)[0]!.status).toBe('waiting');
    expect(b.tracker.release).toHaveBeenCalledWith(attemptId);
    expect(b.events.at(-1)?.data).toMatchObject({ state: 'waiting' });
  });

  it('check (V13-T09): one candidate in the window goes generating; none and two stay unknown; nothing is submitted', async () => {
    const hit = { providerJobId: 'cgt-1', createdAt: 1000 };
    const one = await boot({}, [hit, { providerJobId: 'cgt-far', createdAt: 999_999 }]);
    const a = one.seed('unknown', { job: true });
    const r = await one.call('attempt.confirmUnknown', { attemptId: a.attemptId, action: 'check' });
    expect(r.ok && r.data).toEqual({ attemptId: a.attemptId, state: 'generating', result: 'matched' });
    expect(one.rows('SELECT provider_job_id FROM job WHERE attempt_id = ?', a.attemptId)[0]).toEqual({ provider_job_id: 'cgt-1' });
    expect(one.tracker.track).toHaveBeenCalledWith(one.open.id, a.attemptId);

    const none = await boot({}, []);
    const n = none.seed('unknown', { job: true });
    const rn = await none.call('attempt.confirmUnknown', { attemptId: n.attemptId, action: 'check' });
    expect(rn.ok && rn.data).toEqual({ attemptId: n.attemptId, state: 'unknown', result: 'none' });

    const two = await boot({}, [hit, { providerJobId: 'cgt-2', createdAt: 2000 }]);
    const t = two.seed('unknown', { job: true });
    const rt = await two.call('attempt.confirmUnknown', { attemptId: t.attemptId, action: 'check' });
    expect(rt.ok && rt.data).toMatchObject({ state: 'unknown', result: 'ambiguous', candidates: [{ providerJobId: 'cgt-1' }, { providerJobId: 'cgt-2' }] });
    expect(two.rows('SELECT state FROM attempt WHERE id = ?', t.attemptId)[0]!.state).toBe('unknown');
    for (const b of [one, none, two]) expect(b.submit).not.toHaveBeenCalled();
  });

  it('check: a candidate claimed by another job row is ignored; an adapter without a list answers none', async () => {
    const b = await boot({}, [{ providerJobId: 'cgt-owned', createdAt: 1000 }]);
    b.seed('generating', { job: true, jobId: 'cgt-owned' });
    const { attemptId } = b.seed('unknown', { job: true });
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'check' });
    expect(r.ok && r.data).toMatchObject({ state: 'unknown', result: 'none' });
    const sync = await boot();
    const s = sync.seed('unknown', { job: true });
    const rs = await sync.call('attempt.confirmUnknown', { attemptId: s.attemptId, action: 'check' });
    expect(rs.ok && rs.data).toMatchObject({ state: 'unknown', result: 'none' });
  });

  it.each([
    ['resolution', { resolution: '480p' }],
    ['ratio', { ratio: '1:1' }],
    ['duration', { duration: 9 }],
  ])('check (A-O2): the one candidate in the window with a different %s is not matched; the attempt stays unknown', async (_k, differ) => {
    const cand = { providerJobId: 'cgt-diff', createdAt: 1000, resolution: '1080p', ratio: '16:9', duration: 5, ...differ } as ReconcileCandidate;
    const b = await boot({}, [cand]);
    const { attemptId, takeId } = b.seed('unknown', { job: true });
    b.open.tx((tx) => tx.sqlite.prepare('UPDATE take SET request_json = ? WHERE id = ?').run(JSON.stringify({ settings: { resolution: '1080p', ratio: '16:9' }, durationSec: 5 }), takeId));
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'check' });
    expect(r.ok && r.data).toEqual({ attemptId, state: 'unknown', result: 'none' });
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe('unknown');
    expect(b.rows('SELECT provider_job_id FROM job WHERE attempt_id = ?', attemptId)[0]).toEqual({ provider_job_id: null });
    expect(b.tracker.track).not.toHaveBeenCalled();
  });

  it('abandon: failed with a note, job terminal, slot released', async () => {
    const b = await boot();
    const { attemptId } = b.seed('unknown', { job: true });
    const r = await b.call('attempt.confirmUnknown', { attemptId, action: 'abandon' });
    expect(r.ok && r.data).toEqual({ attemptId, state: 'failed' });
    expect(b.rows('SELECT state, finished_at FROM attempt WHERE id = ?', attemptId)[0]).toEqual({ state: 'failed', finished_at: 7000 });
    expect(b.rows('SELECT terminal FROM job WHERE attempt_id = ?', attemptId)[0]!.terminal).toBe(1);
    expect(b.tracker.release).toHaveBeenCalledWith(attemptId);
  });

  it.each(['waiting', 'generating', 'failed', 'ready', 'downloading'])('rejects every action on a %s attempt', async (state) => {
    const b = await boot({ x: found });
    const { attemptId } = b.seed(state, { job: true });
    for (const action of ['match', 'resubmit', 'abandon'] as const) {
      const r = await b.call('attempt.confirmUnknown', { attemptId, action, providerJobId: 'x' });
      expect(!r.ok && r.error.code).toBe('invalid_request');
    }
    expect(b.rows('SELECT state FROM attempt WHERE id = ?', attemptId)[0]!.state).toBe(state);
  });
});
