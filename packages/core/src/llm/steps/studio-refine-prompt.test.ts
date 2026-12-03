// studio.refinePrompt (S5-T05, H8, 16 §7): conformance against the fake backend: ok, timeout, invalid, unavailable.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StudioRefinePromptInput, StudioRefinePromptOutput } from '@kine/schema';
import { openAppDb, type AppDb } from '../../app/db';
import { ensureNode } from '../../domain/node';
import { kineError } from '../../errors';
import { StreamHub } from '../../events/stream-hub';
import type { Paths, Timers } from '../../host/ports';
import { hook as interruptStale } from '../../project/hooks/interrupt-stale-nodes';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { createFakeBackend, type FakeBackendOptions } from '../backends/fake';
import { createStepRunner, type StepRunResult } from '../runner';
import { discoverSteps } from './registry';
import { refineFallback, step, STUDIO_REFINE_PROMPT_STEP_ID } from './studio-refine-prompt';
import { buildStepRegistry } from './registry';

const migrations = resolve(__dirname, '../../../../../migrations');
const fakeTimers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const realTimers: Timers = { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
const now = 7_000_000;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-studiorefine-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => now },
    timers: fakeTimers,
    hub: new StreamHub({ timers: fakeTimers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [interruptStale],
  });
  project = svc.open(svc.create({ name: 'S', root: join(dir, 'projects') }).id);
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const input = (nodeId: string): StudioRefinePromptInput => ({
  nodeId,
  prompt: 'a dog on a beach',
  modality: 'image',
  capabilities: { modelId: 'seedream-5.5', promptMaxChars: 100, referenceSyntax: '[image 1]' },
  options: { size: '2K' },
  references: [{ kind: 'image', role: 'style' }],
});
const nodeId = (): string =>
  project.tx((tx) => ensureNode(tx, { now, emit: (i) => project.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'k', x: 0, y: 0 }).nodeId);

async function go(backend: FakeBackendOptions | 'unavailable', timeoutMs?: number) {
  const fake = createFakeBackend(backend === 'unavailable' ? {} : backend);
  const runner = createStepRunner({
    backend: () => {
      if (backend === 'unavailable') throw kineError('llm_not_installed', 'gone', { scope: 'llm' });
      return fake;
    },
    steps: buildStepRegistry({ './s.ts': { step: timeoutMs === undefined ? step : { ...step, timeoutMs } } }),
    clock: { now: () => now },
    timers: realTimers,
  });
  const id = nodeId();
  const result = (await runner.runStep({ project }, { stepId: STUDIO_REFINE_PROMPT_STEP_ID, nodeId: id, input: input(id) })) as StepRunResult<StudioRefinePromptOutput>;
  return { result, fake };
}

describe('studio.refinePrompt step', () => {
  it('is discovered, has a 60 s timeout and its context carries the capability card', () => {
    expect(discoverSteps().get('studio.refinePrompt')).toBe(step);
    expect(step.timeoutMs).toBe(60_000);
    const ctx = step.buildContext(input('n'), { projectRoot: dir }) as { user: string };
    expect(ctx.user).toContain('Maximum prompt length: 100');
    expect(ctx.user).toContain('image (style)');
    expect(ctx.user).toContain('a dog on a beach');
  });

  it('ok: returns the refined prompt', async () => {
    const out = { prompt: 'A golden retriever on a beach, 35mm', charCount: 36 };
    const { result, fake } = await go({ script: [{ kind: 'ok', output: out }] });
    expect(result).toMatchObject({ ok: true, output: out });
    expect(refineFallback('raw', result)).toEqual({ state: 'done', prompt: out.prompt });
    expect(fake.calls[0]!.req!.user).toContain('Modality: image');
  });

  it('timeout: raw prompt with the note', async () => {
    const { result } = await go({ script: [{ kind: 'hang' }] }, 20);
    expect(refineFallback('raw', result)).toEqual({ state: 'failed', prompt: 'raw', note: 'Refinement timed out' });
  });

  it('invalid (also over the max length): one retry, then the raw prompt', async () => {
    const bad = { prompt: 'x'.repeat(101), charCount: 101 };
    const { result, fake } = await go({ script: [{ kind: 'ok', output: bad, session: 'S' }, { kind: 'ok', output: {}, session: 'S' }] });
    expect(fake.calls).toHaveLength(2);
    expect(refineFallback('raw', result)).toEqual({ state: 'failed', prompt: 'raw', note: 'Refinement returned an invalid result' });
  });

  it('unavailable: raw prompt, Claude unavailable', async () => {
    const { result } = await go('unavailable');
    expect(result).toMatchObject({ ok: false, outcome: 'paused' });
    expect(refineFallback('raw', result)).toEqual({ state: 'skipped', prompt: 'raw', note: 'Claude unavailable' });
  });
});
