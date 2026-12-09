// film.setBrain and brain.state (FB1-T01b): validation, busy refusal, event, defaults.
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
    set: (payload: unknown) => call('command', 'film.setBrain', payload, stream),
    state: async () => {
      const r = await call('query', 'brain.state', {}, stream);
      if (!r.ok) throw new Error(r.error.code);
      return r.data as { brain: unknown; session: unknown; totals: unknown; lastHitRatio: unknown };
    },
  };
}

const addRun = (o: OpenProject, step: string, status: string) =>
  o.db.sqlite.prepare('INSERT INTO llm_run (id, step, backend, status, started_at) VALUES (?,?,?,?,?)').run(ulid(), step, 'claude-cli', status, 1);
const stored = (o: OpenProject) => (o.db.sqlite.prepare('SELECT brain_json AS j FROM project').get() as { j: string }).j;

describe('film.setBrain', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('film.setBrain')?.stream).toBe('project');
  });

  it('a new film reads the default brain, with an empty session', async () => {
    const r = await boot();
    expect(await r.state()).toEqual({
      brain: { backend: 'claude-cli', model: 'opus', effort: 'medium' },
      session: { state: 'none', estTokens: 0, turns: 0, lastTurnAt: null },
      totals: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
      lastHitRatio: null,
    });
  });

  it('merges the payload, stores it and emits one brain.updated', async () => {
    const r = await boot();
    const res = await r.set({ model: 'sonnet' });
    expect(res).toMatchObject({ ok: true, data: { brain: { backend: 'claude-cli', model: 'sonnet', effort: 'medium' } } });
    expect((await r.state()).brain).toEqual({ backend: 'claude-cli', model: 'sonnet', effort: 'medium' });
    const n = r.open.db.sqlite.prepare("SELECT COUNT(*) AS n FROM event WHERE type = 'brain.updated'").get() as { n: number };
    expect(n.n).toBe(1);
    const ev = r.open.db.sqlite.prepare("SELECT payload_json AS d FROM event WHERE type = 'brain.updated'").get() as { d: string };
    expect(JSON.parse(ev.d)).toMatchObject({ state: 'none', estTokens: 0, turns: 0 });
  });

  it('accepts another registered backend with a free-text model', async () => {
    const r = await boot();
    const res = await r.set({ backend: 'fake', model: 'anything', effort: 'high' });
    expect(res).toMatchObject({ ok: true, data: { brain: { backend: 'fake', model: 'anything', effort: 'high' } } });
  });

  it.each([{ effort: 'Bad' }, { model: 'nope' }, { backend: 'unknown' }])('refuses %j and changes nothing', async (payload) => {
    const r = await boot();
    const before = stored(r.open);
    const res = await r.set(payload);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error.code).toBe('invalid_request');
    expect(stored(r.open)).toBe(before);
  });

  it('is refused with film_busy while a film step runs; a studio step does not block', async () => {
    const r = await boot();
    addRun(r.open, 'studio.refinePrompt', 'running');
    expect((await r.set({ model: 'haiku' })).ok).toBe(true);
    addRun(r.open, 'film.writeGuide', 'running');
    const before = stored(r.open);
    const res = await r.set({ model: 'sonnet' });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error.code).toBe('invalid_request');
      expect(res.error.message.startsWith('film_busy:')).toBe(true);
    }
    expect(stored(r.open)).toBe(before);
  });
});
