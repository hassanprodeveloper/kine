// FB1-T02: `film` steps run with the film's brain (spec 18 §2); studio/app steps are unchanged.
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
import { createStepRunner } from './runner';
import type { AnyStep } from './steps/define';
import { buildStepRegistry, discoverSteps } from './steps/registry';

const migrations = resolve(__dirname, '../../../../migrations');
const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-filmbrain-'));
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

function openFilm(brain: unknown): OpenProject {
  const p = svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
  p.db.sqlite.prepare('UPDATE project SET brain_json = ?').run(JSON.stringify(brain));
  return p;
}

async function run(p: OpenProject, opts: { scope: 'film' | 'studio'; effort: string; vision?: boolean; visionCap?: boolean }) {
  const backend = createFakeBackend({
    script: [],
    capabilities: { effortLevels: ['low', 'medium', 'high'], vision: opts.visionCap ?? true },
  });
  const real = discoverSteps().list().find((s) => s.id === 'take.revise')!;
  const probe = {
    ...real,
    scope: opts.scope,
    effort: opts.effort,
    input: z.any(),
    output: z.any(),
    buildContext: () => ({ user: 'CTX' }),
    requires: opts.vision === true ? { vision: true } : {},
    postValidate: undefined,
    onSuccess: undefined,
  } as unknown as AnyStep;
  const runner = createStepRunner({
    backend: () => backend,
    steps: buildStepRegistry({ './0.ts': { step: probe } }),
    clock: { now: () => 9_000_000 },
    timers: { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) },
  });
  backend.push({ kind: 'ok', output: {} });
  const nodeId = p.tx((tx) => ensureNode(tx, { now: 9_000_000, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'x', x: 0, y: 0 }).nodeId);
  const result = await runner.runStep({ project: p }, { stepId: 'take.revise', nodeId, input: {} });
  return { backend, result };
}

const brain = { backend: 'fake', model: 'm2', effort: 'low' };
const llmRuns = (p: OpenProject): { model: string | null }[] => p.db.sqlite.prepare('SELECT model FROM llm_run').all() as { model: string | null }[];

describe('film brain in the runner (FB1-T02)', () => {
  it('film step: brain model, step hint effort, fromFilm', async () => {
    const p = openFilm(brain);
    const { backend } = await run(p, { scope: 'film', effort: 'high' });
    const req = backend.calls[0]!.req!;
    expect(req.model).toBe('m2');
    expect(req.effort).toBe('high');
    expect(req.fromFilm).toBe(true);
    expect(llmRuns(p)).toEqual([expect.objectContaining({ model: 'm2' })]);
  });

  it('film step: hint the backend does not list falls back to the brain effort', async () => {
    const { backend } = await run(openFilm(brain), { scope: 'film', effort: 'xhigh' });
    expect(backend.calls[0]!.req!.effort).toBe('low');
  });

  it('studio step: today\'s request', async () => {
    const { backend } = await run(openFilm(brain), { scope: 'studio', effort: 'medium' });
    const req = backend.calls[0]!.req!;
    expect(req.model).toBeUndefined();
    expect(req.fromFilm).toBeUndefined();
    expect(req.effort).toBe('medium');
  });

  it('brain naming another backend is not applied', async () => {
    const { backend } = await run(openFilm({}), { scope: 'film', effort: 'high' });
    const req = backend.calls[0]!.req!;
    expect(req.model).toBeUndefined();
    expect(req.fromFilm).toBeUndefined();
    expect(req.effort).toBe('high');
  });

  it('film step needing vision on a backend without it is rejected, no llm_run', async () => {
    const p = openFilm(brain);
    const { result, backend } = await run(p, { scope: 'film', effort: 'high', vision: true, visionCap: false });
    expect(result).toMatchObject({ ok: false, outcome: 'rejected', error: { code: 'llm_capability_missing' } });
    expect(backend.calls).toHaveLength(0);
    expect(llmRuns(p)).toHaveLength(0);
  });
});
