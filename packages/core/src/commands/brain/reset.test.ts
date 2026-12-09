// brain.reset (FB2-T04b): marks the live session reset, journals it, emits once.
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
import llmModule from '../../llm/llm.module';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-brain-'))));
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
    reset: () => call('command', 'brain.reset', {}, stream),
    state: async () => {
      const r = await call('query', 'brain.state', {}, stream);
      if (!r.ok) throw new Error(r.error.code);
      return r.data as { brain: unknown; session: unknown; totals: unknown; lastHitRatio: unknown };
    },
  };
}


const addSession = (o: OpenProject, state: string) => {
  const id = ulid();
  o.db.sqlite
    .prepare('INSERT INTO brain_session (id, backend, native_id, model, effort, pack_hash, est_tokens, turns, state, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(id, 'claude-cli', 'n1', 'opus', 'medium', 'h', 120, 3, state, 1);
  return id;
};
const addRun = (o: OpenProject, step: string, status: string) =>
  o.db.sqlite.prepare('INSERT INTO llm_run (id, step, backend, status, started_at) VALUES (?,?,?,?,?)').run(ulid(), step, 'claude-cli', status, 1);
const count = (o: OpenProject, sql: string) => (o.db.sqlite.prepare(sql).get() as { n: number }).n;

describe('brain.reset', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('brain.reset')?.stream).toBe('project');
  });

  it('resets a warm session, journals it and emits once; a second call does nothing', async () => {
    const r = await boot();
    const id = addSession(r.open, 'warm');
    expect(await r.reset()).toMatchObject({ ok: true, data: { state: 'reset' } });
    expect((r.open.db.sqlite.prepare('SELECT state FROM brain_session WHERE id = ?').get(id) as { state: string }).state).toBe('reset');
    expect(count(r.open, "SELECT COUNT(*) AS n FROM brain_turn WHERE step = 'brain.reset' AND session_id = '" + id + "'")).toBe(1);
    expect(count(r.open, "SELECT COUNT(*) AS n FROM event WHERE type = 'brain.updated'")).toBe(1);
    const ev = r.open.db.sqlite.prepare("SELECT payload_json AS d FROM event WHERE type = 'brain.updated'").get() as { d: string };
    expect(JSON.parse(ev.d)).toMatchObject({ state: 'reset', estTokens: 0, turns: 0 });
    expect(await r.reset()).toMatchObject({ ok: true, data: { state: 'none' } });
    expect(count(r.open, "SELECT COUNT(*) AS n FROM event WHERE type = 'brain.updated'")).toBe(1);
    expect(count(r.open, "SELECT COUNT(*) AS n FROM brain_turn WHERE step = 'brain.reset'")).toBe(1);
  });

  it('resets a stale session too', async () => {
    const r = await boot();
    addSession(r.open, 'stale');
    expect(await r.reset()).toMatchObject({ ok: true, data: { state: 'reset' } });
  });

  it('is refused with film_busy while a film step runs', async () => {
    const r = await boot();
    const id = addSession(r.open, 'warm');
    addRun(r.open, 'film.writeGuide', 'running');
    const res = await r.reset();
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('invalid_request');
      expect(res.error.message.startsWith('film_busy:')).toBe(true);
    }
    expect((r.open.db.sqlite.prepare('SELECT state FROM brain_session WHERE id = ?').get(id) as { state: string }).state).toBe('warm');
  });
});
