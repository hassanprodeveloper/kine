// FB3-T02a: a `film` step runs on the backend its film's brain names (spec 18 §5); an unregistered one pauses the step.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { openAppDb, type AppDb } from '../app/db';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { createFakeBackend } from './backends/fake';
import { readBrain, writeBrain } from './brain/film-brain';
import { DEFAULT_BACKEND_ID, createLlmRegistry } from './registry';
import { createStepRunner } from './runner';
import type { AnyStep } from './steps/define';
import { buildStepRegistry, discoverSteps } from './steps/registry';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-filmbackend-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => 9_000_000 },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const caps = { effortLevels: ['low', 'medium', 'high'] };

function setup(scope: 'film' | 'studio', registered: string[]) {
  const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
  p.tx((tx) => writeBrain(tx, { backend: 'second', model: 'm', effort: 'medium' }));
  const def = createFakeBackend({ id: DEFAULT_BACKEND_ID, script: [], capabilities: caps });
  const second = createFakeBackend({ id: 'second', script: [], capabilities: caps });
  const registry = createLlmRegistry();
  const all = { [DEFAULT_BACKEND_ID]: def, second };
  void all;
  registry.register(def);
  if (registered.includes('second')) registry.register(second);
  const real = discoverSteps().list().find((s) => s.id === 'take.revise')!;
  const probe = { ...real, scope, effort: 'medium', input: z.any(), output: z.any(), buildContext: () => ({ user: 'CTX' }), requires: {}, postValidate: undefined, onSuccess: undefined } as unknown as AnyStep;
  const runner = createStepRunner({
    backend: (id) => registry.get(id ?? DEFAULT_BACKEND_ID),
    steps: buildStepRegistry({ './0.ts': { step: probe } }),
    clock: { now: () => 9_000_000 },
    timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
  });
  def.push({ kind: 'ok', output: {} });
  second.push({ kind: 'ok', output: {} });
  const nodeId = p.tx((tx) => ensureNode(tx, { now: 9_000_000, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'x', x: 0, y: 0 }).nodeId);
  const go = () => runner.runStep({ project: p }, { stepId: 'take.revise', nodeId, input: {} });
  return { p, def, second, registry, nodeId, go };
}

const runs = (p: OpenProject) => p.db.sqlite.prepare('SELECT backend FROM llm_run').all() as { backend: string }[];
const count = (p: OpenProject, t: string) => (p.db.sqlite.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

describe('per-film backend (FB3-T02a)', () => {
  it('film step runs on the brain backend', async () => {
    const s = setup('film', ['second']);
    await s.go();
    expect(s.second.calls).toHaveLength(1);
    expect(s.def.calls).toHaveLength(0);
    expect(runs(s.p)).toEqual([{ backend: 'second' }]);
    expect(s.second.calls[0]!.req!.model).toBe('m');
    expect(s.second.calls[0]!.req!.fromFilm).toBe(true);
  });

  it('studio step runs on the default', async () => {
    const s = setup('studio', ['second']);
    await s.go();
    expect(s.def.calls).toHaveLength(1);
    expect(s.second.calls).toHaveLength(0);
  });

  it('unregistered film backend pauses, loses nothing, resumes when registered', async () => {
    const s = setup('film', []);
    const sessions = [count(s.p, 'brain_session'), count(s.p, 'brain_turn')];
    const r = await s.go();
    expect(r).toMatchObject({ ok: false, outcome: 'paused', error: { code: 'llm_not_installed' } });
    const node = s.p.db.sqlite.prepare('SELECT state, state_reason_json AS error_json FROM node WHERE id = ?').get(s.nodeId) as { state: string; error_json: string };
    expect(node.state).toBe('paused');
    expect(JSON.parse(node.error_json).code).toBe('llm_not_installed');
    expect(count(s.p, 'llm_run')).toBe(0);
    expect(readBrain(s.p.db.sqlite).backend).toBe('second');
    expect([count(s.p, 'brain_session'), count(s.p, 'brain_turn')]).toEqual(sessions);
    s.registry.register(s.second);
    expect(await s.go()).toMatchObject({ ok: true });
    expect(s.second.calls).toHaveLength(1);
  });
});
