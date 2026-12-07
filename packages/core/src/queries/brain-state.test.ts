// brain.state (FB2-T04b): session, totals and hit ratio computed from the film.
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
import { createFakeBackend } from '../llm/backends/fake';
import llmModule from '../llm/llm.module';
import { defineModule } from '../modules';
import projectModule from '../project/project.module';
import type { OpenProject, ProjectService } from '../project/service';
import { appendTurn } from '../llm/brain/journal';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-bstate-'))));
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
  let projects!: ProjectService;
  const probe = defineModule({
    id: 'probe',
    dependsOn: ['project', 'llm'],
    init(c) {
      projects = c.get('projects');
      c.get('llmRegistry').register(createFakeBackend());
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, llmModule, projectModule, probe],
  });
  engines.push(engine);
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    listeners.forEach((cb) => cb({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) }));
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = ((await call('command', 'project.create', { name: 'Brain' }, 'app')) as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const stream = `project:${created.id}`;
  const open: OpenProject = projects.current(created.id)!;
  return {
    open,
    sent,
    state: async () => {
      const r = await call('query', 'brain.state', {}, stream);
      if (!r.ok) throw new Error(r.error.code);
      return r.data as { brain: unknown; session: unknown; totals: unknown; lastHitRatio: unknown };
    },
  };
}

const addSession = (o: OpenProject, state: string, createdAt: number) => {
  const id = ulid();
  o.db.sqlite
    .prepare('INSERT INTO brain_session (id, backend, native_id, model, effort, pack_hash, est_tokens, turns, state, created_at, last_turn_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(id, 'claude-cli', 'n1', 'opus', 'medium', 'h', 120, 3, state, createdAt, 900);
  return id;
};
const addRun = (o: OpenProject, at: number, t: [number, number, number, number] | null) =>
  o.db.sqlite
    .prepare('INSERT INTO llm_run (id, step, backend, status, started_at, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(ulid(), 'film.writeGuide', 'claude-cli', 'done', at, ...(t ?? [null, null, null, null]));
const turn = (o: OpenProject, sessionId: string, step: string, reason: string) =>
  o.tx((tx) => appendTurn(tx, o, { sessionId, runId: null, step, role: 'user', content: { reason }, now: 1 }));

describe('brain.state', () => {
  it('a film with no session reads the FB1 values', async () => {
    const r = await boot();
    expect(await r.state()).toMatchObject({
      session: { state: 'none', estTokens: 0, turns: 0, lastTurnAt: null },
      totals: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      lastHitRatio: null,
    });
  });

  it('sums the runs and takes the hit ratio of the newest run', async () => {
    const r = await boot();
    addRun(r.open, 1, [10, 5, 80, 20]);
    addRun(r.open, 2, [2, 3, 0, 0]);
    const s = await r.state();
    expect(s.totals).toEqual({ input: 12, output: 8, cacheRead: 80, cacheWrite: 20 });
    expect(s.lastHitRatio).toBe(0);
  });

  it('computes cacheRead / (cacheRead + cacheWrite + input)', async () => {
    const r = await boot();
    addRun(r.open, 1, [10, 5, 80, 10]);
    expect((await r.state()).lastHitRatio).toBe(0.8);
  });

  it('runs without tokens give a null ratio and zero totals', async () => {
    const r = await boot();
    addRun(r.open, 1, null);
    const s = await r.state();
    expect(s.lastHitRatio).toBeNull();
    expect(s.totals).toEqual({ input: 0, output: 0, cacheRead: 0, cacheWrite: 0 });
  });

  it('a warm session after its first step reports numbers and no reason', async () => {
    const r = await boot();
    turn(r.open, addSession(r.open, 'warm', 1), 'brain.rebuild', 'first step');
    expect((await r.state()).session).toEqual({ state: 'warm', estTokens: 120, turns: 3, lastTurnAt: 900 });
  });

  it('a rebuilt session reports the rebuild reason', async () => {
    const r = await boot();
    turn(r.open, addSession(r.open, 'warm', 1), 'brain.rebuild', 'model changed');
    expect((await r.state()).session).toMatchObject({ state: 'warm', rebuildReason: 'model changed' });
  });

  it('a stale session reports state stale and its reason', async () => {
    const r = await boot();
    turn(r.open, addSession(r.open, 'stale', 1), 'brain.stale', 'CLI updated');
    expect((await r.state()).session).toMatchObject({ state: 'stale', rebuildReason: 'CLI updated' });
  });

  it('with only a reset session it reports reset and zeros', async () => {
    const r = await boot();
    addSession(r.open, 'reset', 1);
    expect((await r.state()).session).toMatchObject({ state: 'reset', estTokens: 0, turns: 0 });
  });
});
