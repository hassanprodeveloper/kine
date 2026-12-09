// FB2-T02: token columns, context_mode and the journal turns of a `film` step run (spec 18 §4.2, §4.6).
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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


const TOKENS = { input: 11, output: 22, cacheRead: 33, cacheWrite: 44 };
const OutSchema = z.object({ n: z.number() });

function open(): OpenProject {
  return svc.open(svc.create({ name: 'F', root: join(dir, 'projects') }).id);
}

/** The fake backend, with `tokens` added to every result (the fake itself reports none). */
function withTokens(script: Parameters<ReturnType<typeof createFakeBackend>['push']>[0][], tokens: typeof TOKENS | undefined) {
  const b = createFakeBackend({ script });
  const run = b.run.bind(b);
  b.run = async (req, ctx) => ({ ...(await run(req, ctx)), ...(tokens !== undefined ? { tokens } : {}) });
  return b;
}

async function go(scope: 'film' | 'studio', script: Parameters<ReturnType<typeof createFakeBackend>['push']>[0][], tokens: typeof TOKENS | undefined, session?: 'film' | 'fresh') {
  const p = open();
  const backend = withTokens(script, tokens);
  const step = {
    ...discoverSteps().list().find((s) => s.id === 'take.revise')!,
    id: 'test.journal',
    scope,
    ...(session !== undefined ? { session } : {}),
    input: z.any(),
    output: OutSchema,
    buildContext: () => ({ user: 'STEP TEXT' }),
    requires: {},
    postValidate: undefined,
    onSuccess: undefined,
  } as unknown as AnyStep;
  const runner = createStepRunner({
    backend: () => backend,
    steps: buildStepRegistry({ './0.ts': { step } }),
    clock: { now: () => 9_000_000 },
    timers,
  });
  const nodeId = p.tx((tx) => ensureNode(tx, { now: 9_000_000, emit: (i) => p.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: 'x', x: 0, y: 0 }).nodeId);
  const result = await runner.runStep({ project: p }, { stepId: 'test.journal', nodeId, input: {} });
  const runs = p.db.sqlite.prepare('SELECT * FROM llm_run ORDER BY started_at, id').all() as Record<string, unknown>[];
  const turns = p.db.sqlite.prepare('SELECT * FROM brain_turn ORDER BY created_at, content_rel_path').all() as Record<string, unknown>[];
  return { p, result, runs, turns, read: (rel: unknown) => JSON.parse(readFileSync(join(p.root, String(rel)), 'utf8')) as Record<string, unknown> };
}

describe('film step journal (FB2-T02)', () => {
  it('a film step writes replay, the four token columns and a user then assistant turn', async () => {
    const { runs, turns, read, p } = await go('film', [{ kind: 'ok', output: { n: 1 } }], TOKENS);
    expect(p.db.sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ context_mode: 'replay', input_tokens: 11, output_tokens: 22, cache_read_tokens: 33, cache_write_tokens: 44 });
    expect(turns.map((t) => [t.role, t.session_id, t.run_id])).toEqual([['user', null, runs[0]!.id], ['assistant', null, runs[0]!.id]]);
    expect(read(turns[0]!.content_rel_path)).toEqual({ step: 'test.journal', message: 'STEP TEXT' });
    expect(read(turns[1]!.content_rel_path)).toEqual({ output: { n: 1 } });
    expect(turns[1]).toMatchObject({ input_tokens: 11, output_tokens: 22, cache_read_tokens: 33, cache_write_tokens: 44 });
    expect(turns[0]).toMatchObject({ input_tokens: null });
  });

  it('a film step declaring session fresh (a check like take.review) writes fresh', async () => {
    const { runs } = await go('film', [{ kind: 'ok', output: { n: 1 } }], TOKENS, 'fresh');
    expect(runs[0]).toMatchObject({ context_mode: 'fresh' });
  });

  it('a film step that joins the film session (scene.plan) stays replay while warm mode is off', async () => {
    const { runs } = await go('film', [{ kind: 'ok', output: { n: 1 } }], TOKENS, 'film');
    expect(runs[0]).toMatchObject({ context_mode: 'replay' });
  });

  it('a studio step writes fresh and no turn', async () => {
    const { runs, turns } = await go('studio', [{ kind: 'ok', output: { n: 1 } }], TOKENS);
    expect(runs[0]).toMatchObject({ context_mode: 'fresh', input_tokens: 11 });
    expect(turns).toEqual([]);
  });

  it('an invalid then valid run writes four turns; the retry message carries the issues', async () => {
    const { runs, turns, read } = await go('film', [{ kind: 'ok', output: { n: 'x' } }, { kind: 'ok', output: { n: 2 } }], TOKENS);
    expect(runs).toHaveLength(2);
    expect(turns.map((t) => t.role)).toEqual(['user', 'assistant', 'user', 'assistant']);
    const retry = read(turns[2]!.content_rel_path).message as string;
    expect(retry.startsWith('STEP TEXT\n\n')).toBe(true);
    expect(retry.length).toBeGreaterThan('STEP TEXT\n\n'.length);
  });

  it('a failed run journals the error', async () => {
    const { turns, read } = await go('film', [{ kind: 'crash', message: 'boom' }], TOKENS);
    expect(turns.map((t) => t.role)).toEqual(['user', 'assistant']);
    expect(read(turns[1]!.content_rel_path)).toHaveProperty('error');
  });

  it('a backend that reports no tokens leaves the columns NULL', async () => {
    const { runs, turns } = await go('film', [{ kind: 'ok', output: { n: 1 } }], undefined);
    expect(runs[0]).toMatchObject({ context_mode: 'replay', input_tokens: null, output_tokens: null, cache_read_tokens: null, cache_write_tokens: null });
    expect(turns[1]).toMatchObject({ input_tokens: null });
  });
});
