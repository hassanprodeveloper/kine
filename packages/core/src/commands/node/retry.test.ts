// node.retry (Q-1-111): failed/interrupted -> working through the per-type starter; scenes re-runs the extraction.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, type ScriptExtractOutput } from '@kine/schema';
import { openAppDb, type AppDb } from '../../app/db';
import { StreamHub } from '../../events/stream-hub';
import type { Paths, Timers } from '../../host/ports';
import { createFakeBackend } from '../../llm/backends/fake';
import { createStepRunner, type StepRunner } from '../../llm/runner';
import { buildStepRegistry } from '../../llm/steps/registry';
import { step } from '../../llm/steps/script-extract';
import { buildNodeWorkRegistry, discoverNodeWork } from '../../node-work/registry';
import type { EngineContext } from '../../modules';
import { hook as scriptNode } from '../../project/hooks/script-node';
import { createProjectService, type OpenProject, type ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';
import type { HandlerCtx } from '../define';
import { command as approve } from '../script/approve';
import { saveScriptVersion } from '../script/paste';
import { command as retry } from './retry';

const migrations = resolve(__dirname, '../../../../../migrations');
const timers: Timers = { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) };
const idle: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let runner: StepRunner;
let now: number;

const good: ScriptExtractOutput = {
  scenes: [1, 2].map((n) => ({ number: n, slugline: `INT. R${n} - DAY`, summary: `S${n}`, characters: [], location: null, estDurationSec: 10, dialogue: [] })),
  subjects: [],
};

function boot(script: Parameters<typeof createFakeBackend>[0]) {
  const backend = createFakeBackend(script);
  runner = createStepRunner({ backend: () => backend, steps: buildStepRegistry({ './x.ts': { step } }), clock: { now: () => now }, timers });
  return backend;
}
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-retry-'));
  now = 6_000_000;
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => now },
    timers: idle,
    hub: new StreamHub({ timers: idle }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 1, appVersion: 't', isPidAlive: () => true },
    hooks: [scriptNode],
  });
  project = svc.open(svc.create({ name: 'Retry', root: join(dir, 'projects') }).id);
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = (): HandlerCtx => ({
  client: { id: 'c', permissions: [] },
  now,
  projectId: project.id,
  engine: { get: (k: string) => ({ projects: svc, llmRunner: runner })[k as 'projects'], now: () => now } as unknown as EngineContext,
});
const q = (sql: string, ...a: unknown[]) => project.db.sqlite.prepare(sql).all(...a) as Record<string, unknown>[];
const state = (id: string) => (q('SELECT state FROM node WHERE id = ?', id)[0] as { state: string }).state;
async function until(fn: () => boolean): Promise<void> {
  for (let i = 0; i < 300 && !fn(); i++) await new Promise((r) => setTimeout(r, 10));
  expect(fn()).toBe(true);
}
/** An approved script whose scenes node is `interrupted` (as after a relaunch, 04 §2). */
function interruptedScenesNode(): string {
  const { versionId } = saveScriptVersion(ctx(), 'INT. R1 - DAY\n', 'pasted');
  const { scenesNodeId } = approve.handle(ctx(), { versionId }) as { scenesNodeId: string };
  project.db.sqlite.prepare("UPDATE node SET state = 'interrupted' WHERE id = ?").run(scenesNodeId);
  return scenesNodeId;
}
const run = (id: string) => retry.handle(ctx(), { id });
const code = (fn: () => unknown): string => {
  try {
    fn();
    return 'ok';
  } catch (e) {
    return (e as { kine?: { code: string } }).kine?.code ?? String(e);
  }
};

describe('node.retry', () => {
  it('is registered on the project stream with its schema', () => {
    expect(discoverCommands().get('node.retry')?.stream).toBe('project');
    expect(commandSchemas['node.retry']).toBeDefined();
  });

  it('re-runs the scenes extraction of an interrupted node: scenes, film.md v1 and ready', async () => {
    const backend = boot({ script: [{ kind: 'ok', output: good }] });
    const id = interruptedScenesNode();
    expect(run(id)).toEqual({ id });
    await until(() => state(id) === 'ready');
    expect(backend.calls).toHaveLength(1);
    expect(q('SELECT folder_name FROM scene ORDER BY order_key')).toEqual([{ folder_name: 'S001_r1-day' }, { folder_name: 'S002_r2-day' }]);
    expect(q('SELECT rel_path FROM film_context_rev')).toEqual([{ rel_path: 'context/history/001.md' }]);
  });

  it('also retries a failed node, and a retry that fails again leaves it failed and retryable', async () => {
    boot({ script: [{ kind: 'ok', output: {} }, { kind: 'ok', output: {} }, { kind: 'ok', output: good }] });
    const id = interruptedScenesNode();
    project.db.sqlite.prepare("UPDATE node SET state = 'failed' WHERE id = ?").run(id);
    run(id);
    await until(() => state(id) === 'failed' && q("SELECT 1 FROM llm_run WHERE status = 'failed'").length === 2);
    expect(q('SELECT * FROM scene')).toEqual([]);
    run(id);
    await until(() => state(id) === 'ready');
    expect(q('SELECT * FROM scene')).toHaveLength(2);
  });

  it('refuses a node that is not failed or interrupted with invalid_request', () => {
    boot({ script: [] });
    const id = interruptedScenesNode();
    for (const s of ['preparing', 'working', 'ready', 'paused']) {
      project.db.sqlite.prepare('UPDATE node SET state = ? WHERE id = ?').run(s, id);
      expect(code(() => run(id))).toBe('invalid_request');
    }
  });

  it('refuses an unknown node and a node type without a starter', () => {
    boot({ script: [] });
    expect(code(() => run('01ARZ3NDEKTSV4RRFFQ69G5FAV'))).toBe('invalid_request');
    const scriptNodeId = (q("SELECT id FROM node WHERE type = 'script'")[0] as { id: string }).id;
    project.db.sqlite.prepare("UPDATE node SET state = 'failed' WHERE id = ?").run(scriptNodeId);
    expect(code(() => run(scriptNodeId))).toBe('invalid_request');
  });

  it('two quick retries start one extraction', async () => {
    const backend = boot({ script: [{ kind: 'ok', output: good }, { kind: 'ok', output: good }] });
    const id = interruptedScenesNode();
    run(id);
    run(id);
    await until(() => state(id) === 'ready');
    expect(backend.calls).toHaveLength(1);
  });
});

describe('node.retry preflight errors', () => {
  it.each(['missing', 'unreadable'])('a %s script file rejects with the error and the node stays retryable', async (kind) => {
    const backend = boot({ script: [{ kind: 'ok', output: good }] });
    const id = interruptedScenesNode();
    const file = join(project.root, 'script/v001.md');
    rmSync(file);
    if (kind === 'unreadable') mkdirSync(file); // reading a directory fails
    expect(code(() => run(id))).toBe('internal');
    await new Promise((r) => setTimeout(r, 30));
    expect(state(id)).toBe('interrupted');
    expect(backend.calls).toHaveLength(0);
    expect(q('SELECT * FROM llm_run')).toEqual([]);
    // the file comes back: the same node retries fine
    rmSync(file, { recursive: true, force: true });
    writeFileSync(file, 'INT. R1 - DAY\n');
    run(id);
    await until(() => state(id) === 'ready');
  });
});

describe('node-work discovery', () => {
  it('finds the scenes and shots starters by convention; duplicates are rejected', () => {
    expect(discoverNodeWork().get('scenes')?.type).toBe('scenes');
    expect(discoverNodeWork().get('shots')?.type).toBe('shots');
    expect(discoverNodeWork().get('sheet')).toBeUndefined();
    const w = { type: 't', prepare: () => () => Promise.resolve() };
    expect(() => buildNodeWorkRegistry({ './a.ts': { starter: w }, './b.ts': { starter: w } })).toThrow(/duplicate/);
  });
});
