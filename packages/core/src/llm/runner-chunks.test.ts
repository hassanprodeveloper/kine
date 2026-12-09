// `runChunks` (Q-1-114) against the FakeBackend: resume vs regenerate, cancel/close, unexpected throws, the merge transaction.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as z from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { createFakeBackend, type FakeBackend } from './backends/fake';
import { createStepRunner, type StepRunner } from './runner';
import { defineStep } from './steps/define';
import { buildStepRegistry } from './steps/registry';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let project: OpenProject;
let now: number;
const fakeTimers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
const realTimers: Timers = { setTimeout: (cb, ms) => setTimeout(cb, ms), clearTimeout: (h) => clearTimeout(h as NodeJS.Timeout) };

const OutSchema = z.object({ title: z.string(), n: z.number().int() });
type Out = z.infer<typeof OutSchema>;
const good = (n: number): Out => ({ title: 'T', n });

interface Hooks {
  onSuccess?(output: Out): void;
  buildContext?(text: string): Promise<void>;
}
const chunkStep = (h: Hooks = {}) =>
  defineStep<{ text: string }, Out>({
    id: 'test.chunk',
    scope: 'app',
    input: z.object({ text: z.string() }),
    output: OutSchema,
    instructions: 'x',
    buildContext: async (i) => {
      await h.buildContext?.(i.text);
      return { user: i.text };
    },
    effort: 'medium',
    maxTurns: 3,
    onSuccess: (_tx, out) => h.onSuccess?.(out),
  });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-runner-'));
  now = 7_000_000;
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
  const created = svc.create({ name: 'Runner', root: join(dir, 'projects') });
  project = svc.open(created.id);
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});


let backend: FakeBackend;
let runner: StepRunner;
function rig(h: Hooks = {}): void {
  backend = createFakeBackend();
  runner = createStepRunner({
    backend: () => backend,
    steps: buildStepRegistry({ './test.ts': { step: chunkStep(h) } }),
    clock: { now: () => now },
    timers: realTimers,
  });
}
function node(state?: 'ready' | 'failed'): string {
  return project.tx((tx) => ensureNode(tx, { now, emit: (i) => project.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: `k${Math.random()}`, x: 0, y: 0, ...(state ? { state } : {}) }).nodeId);
}
const nodeRow = (id: string) => project.db.sqlite.prepare('SELECT state, state_reason_json FROM node WHERE id = ?').get(id) as { state: string; state_reason_json: string | null };
const runRows = () => project.db.sqlite.prepare('SELECT status, error_json FROM llm_run ORDER BY started_at, rowid').all() as { status: string; error_json: string | null }[];
const chunks = (nodeId: string, texts: string[], signal?: AbortSignal) =>
  runner.runChunks<{ text: string }, Out>({ project, ...(signal ? { signal } : {}) }, { stepId: 'test.chunk', nodeId, inputs: texts.map((text) => ({ text })), merge: (o) => ({ title: 'merged', n: o.length }) });
const until = async (cond: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !cond(); i++) await new Promise((r) => setTimeout(r, 5));
};

describe('runChunks', () => {
  it('first start: every chunk runs, one merged onSuccess, node ready, runId absent', async () => {
    const seen: Out[] = [];
    rig({ onSuccess: (o) => void seen.push(o) });
    backend.push({ kind: 'ok', output: good(1) }, { kind: 'ok', output: good(2) });
    const id = node();
    const got = await chunks(id, ['a', 'b']);
    expect(got).toMatchObject({ ok: true, output: { title: 'merged', n: 2 } });
    expect(got.ok && got.runId).toBeFalsy();
    expect(seen).toEqual([{ title: 'merged', n: 2 }]);
    expect(nodeRow(id).state).toBe('ready');
    // FB2-T03: chunk runs never join the film session.
    expect(project.db.sqlite.prepare('SELECT context_mode AS m FROM llm_run').all()).toEqual([{ m: 'fresh' }, { m: 'fresh' }]);
  });

  it('resume (failed node) reuses finished chunks; regenerate (ready node) runs every chunk again (I1)', async () => {
    rig();
    const id = node();
    backend.push({ kind: 'ok', output: good(1) }, { kind: 'ok', output: good(2) });
    await chunks(id, ['a', 'b']);
    expect(backend.calls).toHaveLength(2);
    // regenerate: the node is `ready`, the earlier runs have the same input hashes, yet every chunk is called
    backend.push({ kind: 'ok', output: good(3) }, { kind: 'ok', output: good(4) });
    await chunks(id, ['a', 'b']);
    expect(backend.calls).toHaveLength(4);
    // resume: a failed node reuses them
    project.db.sqlite.prepare("UPDATE node SET state = 'failed' WHERE id = ?").run(id);
    await chunks(id, ['a', 'b']);
    expect(backend.calls).toHaveLength(4);
    expect(nodeRow(id).state).toBe('ready');
  });

  it('a caller abort cancels in-flight chunks: runs cancelled, node interrupted, onSuccess never called', async () => {
    let called = 0;
    rig({ onSuccess: () => void called++ });
    backend.push({ kind: 'hang' }, { kind: 'hang' });
    const id = node();
    const ac = new AbortController();
    const p = chunks(id, ['a', 'b'], ac.signal);
    await until(() => backend.calls.length === 2);
    ac.abort();
    const got = await p;
    expect(got).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(runRows().map((r) => r.status)).toEqual(['cancelled', 'cancelled']);
    expect(nodeRow(id).state).toBe('interrupted');
    expect(called).toBe(0);
  });

  it('project close (cancelProject) aborts the chunks and writes nothing to the node', async () => {
    let called = 0;
    rig({ onSuccess: () => void called++ });
    backend.push({ kind: 'hang' }, { kind: 'hang' });
    const id = node();
    const p = chunks(id, ['a', 'b']);
    await until(() => backend.calls.length === 2);
    runner.cancelProject(project.id);
    const got = await p;
    expect(got.ok).toBe(false);
    expect(nodeRow(id).state).toBe('working'); // closed flight: the next open reconciles (08 §6)
    expect(called).toBe(0);
  });

  it('an unexpected throw in one chunk fails the node (internal) but leaves sibling chunks cancelled, not failed', async () => {
    rig({
      buildContext: async (text) => {
        if (text !== 'bad') return;
        await until(() => backend.calls.length >= 1); // the sibling is running now
        throw new Error('ctx boom');
      },
    });
    backend.push({ kind: 'hang' });
    const id = node();
    const statuses: string[] = [];
    project.events.on('llm.run.updated', (e) => void statuses.push(String(e.data.status)));
    const got = await chunks(id, ['a', 'bad']);
    expect(got).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'internal' } });
    expect(nodeRow(id).state).toBe('failed');
    expect(JSON.parse(nodeRow(id).state_reason_json!)).toMatchObject({ code: 'internal', message: expect.stringContaining('Chunk 2/2') });
    expect(runRows().map((r) => r.status)).toEqual(['cancelled']);
    expect(statuses).toEqual(['running', 'cancelled']); // the sibling is never reported `failed`
  });

  it('a failure in the merge transaction rolls back and fails the node; chunk runs stay succeeded for the retry', async () => {
    rig({ onSuccess: () => { throw new Error('write boom'); } });
    backend.push({ kind: 'ok', output: good(1) }, { kind: 'ok', output: good(2) });
    const id = node();
    const got = await chunks(id, ['a', 'b']);
    expect(got).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'internal', message: 'write boom' } });
    expect(nodeRow(id).state).toBe('failed');
    expect(runRows().map((r) => r.status)).toEqual(['succeeded', 'succeeded']);
  });
});
