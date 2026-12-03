// Step runner against the FakeBackend (14 §5): llm_run rows, validation + retry once, node states, concurrency, logs.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import * as z from 'zod';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { kineError } from '../errors';
import { ensureNode } from '../domain/node';
import { StreamHub } from '../events/stream-hub';
import type { Paths, ProcessRunner, Timers } from '../host/ports';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { createFakeBackend, fakeError, type FakeBackend, type FakeBackendOptions } from './backends/fake';
import { RunLog, STDERR_MAX_BYTES } from './run-log';
import { createStepRunner, killOrphanPid, LLM_RUN_STATUSES, type StepRunner, type StepRunnerDeps, type StepRunResult } from './runner';
import { defineStep, outputJsonSchema, TIMEOUT_TEXT_MS, type AnyStep } from './steps/define';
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
const echo = (over: Partial<Parameters<typeof defineStep<{ text: string }, Out>>[0]> = {}) =>
  defineStep<{ text: string }, Out>({
    id: 'test.echo',
    scope: 'app',
    input: z.object({ text: z.string() }),
    output: OutSchema,
    instructions: 'Be helpful.',
    buildContext: (i) => ({ user: `Say: ${i.text}`, attachments: [] }),
    effort: 'medium',
    maxTurns: 3,
    ...over,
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

interface Rig {
  runner: StepRunner;
  backend: FakeBackend;
  step: AnyStep;
}
function rig(opts: { backend?: FakeBackendOptions; step?: AnyStep; concurrency?: () => number; timers?: Timers; skills?: StepRunnerDeps['skills'] } = {}): Rig {
  const backend = createFakeBackend(opts.backend);
  const step = opts.step ?? echo();
  const runner = createStepRunner({
    backend: () => backend,
    steps: buildStepRegistry({ './test.ts': { step } }),
    clock: { now: () => now },
    timers: opts.timers ?? realTimers,
    ...(opts.concurrency ? { concurrency: opts.concurrency } : {}),
    ...(opts.skills ? { skills: opts.skills } : {}),
  });
  return { runner, backend, step };
}
function node(state?: 'ready' | 'working' | 'failed'): string {
  return project.tx((tx) => ensureNode(tx, { now, emit: (i) => project.events.emit(i) }, { type: 'script', canvas: 'root', refId: null, idemKey: `k${Math.random()}`, x: 0, y: 0, ...(state ? { state } : {}) }).nodeId);
}
const nodeRow = (id: string) => project.db.sqlite.prepare('SELECT state, state_reason_json FROM node WHERE id = ?').get(id) as { state: string; state_reason_json: string | null };
const runs = () => project.db.sqlite.prepare('SELECT * FROM llm_run ORDER BY started_at, rowid').all() as Record<string, unknown>[];
const good: Out = { title: 'T', n: 1 };
const run = (r: Rig, nodeId: string, over: { signal?: AbortSignal } = {}): Promise<StepRunResult> =>
  r.runner.runStep({ project, ...over }, { stepId: 'test.echo', nodeId, input: { text: 'hi' } });
function deferred(): { promise: Promise<void>; resolve(): void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}
const flush = () => new Promise((r) => setTimeout(r, 5));

describe('skills', () => {
  const two = [
    { name: 'a', body: 'BODY A', sha256: 'h1' },
    { name: 'b', body: 'BODY B', sha256: 'h2' },
  ];
  it('passes resolved skills in order to the backend and records name + sha256 in skills_json', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: good }] }, skills: () => two });
    await run(r, node());
    expect(r.backend.calls[0]?.req?.skills).toEqual([{ name: 'a', body: 'BODY A' }, { name: 'b', body: 'BODY B' }]);
    expect(JSON.parse(String(runs()[0]?.skills_json))).toEqual([{ name: 'a', sha256: 'h1' }, { name: 'b', sha256: 'h2' }]);
  });
  it('looks the selection up under skillsTargetId when given, else the node', async () => {
    const seen: string[] = [];
    const r = rig({ backend: { script: [{ kind: 'ok', output: good }, { kind: 'ok', output: good }] }, skills: (_p, target) => (seen.push(target), []) });
    const id = node();
    await r.runner.runStep({ project }, { stepId: 'test.echo', nodeId: id, skillsTargetId: 'scene-1', input: { text: 'hi' } });
    await run(r, node());
    expect(seen[0]).toBe('scene-1');
    expect(seen[1]).not.toBe('scene-1');
  });
  it('with no skills the request has no skills key and skills_json is null', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: good }] }, skills: () => [] });
    await run(r, node());
    expect(r.backend.calls[0]?.req).not.toHaveProperty('skills');
    expect(runs()[0]?.skills_json).toBeNull();
  });
});

describe('success', () => {
  it('writes a succeeded llm_run row, moves the node to ready and returns the validated output', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: { ...good, extra: 'dropped' }, session: 'cli-1', costEstimateUsd: 0.25, model: 'm1' }] } });
    const id = node();
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: true, output: good, attempts: 1 });
    expect(nodeRow(id)).toMatchObject({ state: 'ready', state_reason_json: null });
    const [row] = runs();
    expect(row).toMatchObject({
      node_id: id, step: 'test.echo', backend: 'fake', backend_version: 'fake-1.0.0', model: 'm1', status: 'succeeded',
      session_id: 'cli-1', cost_estimate_usd: 0.25, attempt: 1, error_json: null, started_at: now, finished_at: now,
    });
    expect(row?.input_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.result_rel_path).toBe(`context/runs/${row?.id}/output.json`);
    expect(JSON.parse(readFileSync(join(project.root, String(row?.result_rel_path)), 'utf8'))).toMatchObject({ title: 'T' });
  });

  it('builds the request: schema title = step id, system text, user text, effort, limits', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: good }] }, step: echo({ timeoutMs: 1234 }) });
    await run(r, node());
    const req = r.backend.calls[0]?.req;
    expect(req).toMatchObject({ stepId: 'test.echo', system: 'Be helpful.', user: 'Say: hi', effort: 'medium', maxTurns: 3, timeoutMs: 1234, workingDir: project.root });
    expect(req?.outputSchema.title).toBe('test.echo');
    expect(req?.outputSchema).toEqual(outputJsonSchema(r.step));
    expect(req?.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(req?.runId).toBe(runs()[0]?.id);
  });

  it('defaults to the 180 s text timeout, omits effort the backend does not list, appends the schema for non-native backends', async () => {
    const r = rig({ backend: { capabilities: { structuredOutput: 'prompt-only', effortLevels: ['low'] }, script: [{ kind: 'ok', output: good }] } });
    await run(r, node());
    const req = r.backend.calls[0]?.req;
    expect(req?.timeoutMs).toBe(TIMEOUT_TEXT_MS);
    expect(req?.effort).toBeUndefined();
    expect(req?.system).toContain('Be helpful.');
    expect(req?.system).toContain('"title": "test.echo"');
  });

  it('emits llm.run.updated (running, succeeded) and node.upserted (working, ready); progress becomes volatile llm.progress', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: good, progress: [{ kind: 'event', phase: 'thinking', event: { type: 'assistant' } }] }] } });
    const id = node();
    const seen: string[] = [];
    project.events.on('llm.run.updated', (e) => void seen.push(`run:${e.data.status}`));
    project.events.on('node.upserted', (e) => void seen.push(`node:${e.data.state}`));
    project.events.on('llm.progress', (e) => void seen.push(`progress:${e.data.phase}`));
    await run(r, id);
    expect(seen).toEqual(['node:working', 'run:running', 'progress:thinking', 'run:succeeded', 'node:ready']);
  });

  it('starts from every restartable node state', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: good }, { kind: 'ok', output: good }] } });
    expect(await run(r, node('ready'))).toMatchObject({ ok: true });
    expect(await run(r, node('failed'))).toMatchObject({ ok: true });
  });

  it('rejects an unknown step, bad input, unknown node and a node already working', async () => {
    const r = rig();
    await expect(r.runner.runStep({ project }, { stepId: 'nope', nodeId: node(), input: {} })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(r.runner.runStep({ project }, { stepId: 'test.echo', nodeId: node(), input: { text: 5 } })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(run(r, 'missing')).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(run(r, node('working'))).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });
});

describe('validation and the single retry (08 §5)', () => {
  it('continues the session when the backend has sessions, with only the issues', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: { title: 1 }, session: 'S' }, { kind: 'ok', output: good, session: 'S' }] } });
    const id = node();
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: true, attempts: 2 });
    expect(r.backend.calls.map((c) => c.method)).toEqual(['run', 'continue']);
    expect(r.backend.calls[1]?.session).toBe('S');
    expect(r.backend.calls[1]?.message).toMatch(/^Your previous output failed validation: .*title.*; return the corrected object/);
    const rows = runs();
    expect(rows.map((x) => [x.attempt, x.status])).toEqual([[1, 'failed'], [2, 'succeeded']]);
    expect(JSON.parse(String(rows[0]?.error_json))).toMatchObject({ code: 'llm_invalid_output' });
    expect(nodeRow(id).state).toBe('ready');
  });

  it('runs fresh with the issues appended when the backend has no sessions', async () => {
    const r = rig({ backend: { capabilities: { sessions: false }, script: [{ kind: 'ok', output: {} }, { kind: 'ok', output: good }] } });
    expect(await run(r, node())).toMatchObject({ ok: true, attempts: 2 });
    expect(r.backend.calls.map((c) => c.method)).toEqual(['run', 'run']);
    const [a, b] = r.backend.calls.map((c) => c.req!);
    expect(b!.user.startsWith('Say: hi')).toBe(true);
    expect(b!.user).toContain('Your previous output failed validation:');
    expect(b!.sessionId).not.toBe(a!.sessionId);
    expect(b!.runId).not.toBe(a!.runId);
  });

  it('falls back to a fresh run when the first result carries no session id', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: {} }, { kind: 'ok', output: good }] } });
    expect(await run(r, node())).toMatchObject({ ok: true });
    expect(r.backend.calls.map((c) => c.method)).toEqual(['run', 'run']);
  });

  it('fails the node with llm_invalid_output after a second invalid output, keeping the output in the run log', async () => {
    const r = rig({ backend: { script: [{ kind: 'ok', output: {}, session: 'S' }, { kind: 'ok', output: { title: 'x' }, session: 'S' }] } });
    const id = node();
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'llm_invalid_output' } });
    expect(r.backend.calls).toHaveLength(2); // exactly one retry
    expect(nodeRow(id).state).toBe('failed');
    expect(JSON.parse(nodeRow(id).state_reason_json!)).toMatchObject({ code: 'llm_invalid_output', retryable: true });
    const last = runs()[1]!;
    expect(last.status).toBe('failed');
    expect(JSON.parse(readFileSync(join(project.root, `context/runs/${last.id}/output.json`), 'utf8'))).toEqual({ title: 'x' });
  });

  it('treats postValidate issues like zod issues', async () => {
    const r = rig({
      step: echo({ postValidate: (o) => (o.n < 5 ? ['n must be at least 5'] : []) }),
      backend: { script: [{ kind: 'ok', output: good, session: 'S' }, { kind: 'ok', output: { title: 'T', n: 9 }, session: 'S' }] },
    });
    expect(await run(r, node())).toMatchObject({ ok: true, output: { n: 9 } });
    expect(r.backend.calls[1]?.message).toContain('n must be at least 5');
  });
});

describe('capability matching (08)', () => {
  it('vision=false + requires.vision -> llm_capability_missing, node state unchanged, no run, backend untouched', async () => {
    const r = rig({ backend: { capabilities: { vision: false } }, step: echo({ requires: { vision: true } }) });
    const id = node('ready');
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: false, outcome: 'rejected', error: { code: 'llm_capability_missing', retryable: false } });
    expect(nodeRow(id).state).toBe('ready');
    expect(runs()).toHaveLength(0);
    expect(r.backend.calls).toHaveLength(0);
  });
});

describe('errors map to node states (09)', () => {
  it.each([['llm_signed_out'], ['llm_limit'], ['llm_credit']] as const)('%s -> run failed, node paused, never retried', async (code) => {
    const r = rig({ backend: { script: [{ kind: 'error', error: fakeError(code) }] } });
    const id = node();
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: false, outcome: 'paused', error: { code } });
    expect(nodeRow(id).state).toBe('paused');
    expect(JSON.parse(nodeRow(id).state_reason_json!)).toMatchObject({ code });
    expect(runs()[0]?.status).toBe('failed');
    expect(r.backend.calls).toHaveLength(1);
  });

  it.each([['llm_failed'], ['llm_incompatible'], ['llm_timeout']] as const)('%s -> run failed, node failed', async (code) => {
    const r = rig({ backend: { script: [{ kind: 'error', error: fakeError(code, 'm', { retryable: true }) }] } });
    const id = node();
    expect(await run(r, id)).toMatchObject({ ok: false, outcome: 'failed', error: { code } });
    expect(nodeRow(id).state).toBe('failed');
    expect(runs()[0]?.status).toBe('failed');
  });

  it.each([
    ['network loss', { kind: 'error', error: fakeError('network_unreachable') }],
    ['process crash', { kind: 'crash' }],
  ] as const)('%s -> run interrupted, node interrupted, never retried', async (_n, step) => {
    const r = rig({ backend: { script: [step, { kind: 'ok', output: good }] } });
    const id = node();
    expect(await run(r, id)).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(nodeRow(id).state).toBe('interrupted');
    expect(JSON.parse(nodeRow(id).state_reason_json!)).toMatchObject({ code: 'interrupted', retryable: true });
    expect(runs()[0]?.status).toBe('interrupted');
    expect(r.backend.calls).toHaveLength(1);
  });

  it('abort -> run cancelled, node interrupted, never retried', async () => {
    const r = rig({ backend: { script: [{ kind: 'hang' }, { kind: 'ok', output: good }] } });
    const id = node();
    const ac = new AbortController();
    const p = run(r, id, { signal: ac.signal });
    await flush();
    ac.abort();
    expect(await p).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(runs()[0]?.status).toBe('cancelled');
    expect(nodeRow(id).state).toBe('interrupted');
    expect(r.backend.calls).toHaveLength(1);
  });

  it('timeout -> backend signal aborted, run failed llm_timeout, node failed', async () => {
    const r = rig({ backend: { script: [{ kind: 'hang' }] }, step: echo({ timeoutMs: 20 }) });
    const id = node();
    expect(await run(r, id)).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'llm_timeout', retryable: true } });
    expect(nodeRow(id).state).toBe('failed');
    expect(runs()[0]?.status).toBe('failed');
  });

  it('an unavailable backend pauses the node with llm_not_installed (Q-1-98), no run row', async () => {
    const runner = createStepRunner({
      backend: () => {
        throw kineError('llm_not_installed', 'gone', { scope: 'llm' });
      },
      steps: buildStepRegistry({ './t.ts': { step: echo() } }),
      clock: { now: () => now },
      timers: realTimers,
    });
    const id = node();
    expect(await runner.runStep({ project }, { stepId: 'test.echo', nodeId: id, input: { text: 'a' } })).toMatchObject({ ok: false, outcome: 'paused', error: { code: 'llm_not_installed' } });
    expect(nodeRow(id).state).toBe('paused');
    expect(JSON.parse(nodeRow(id).state_reason_json!)).toMatchObject({ code: 'llm_not_installed' });
    expect(runs()).toHaveLength(0);
  });

  it('a specific backend error keeps its meaning even when an abort happened (not classified as cancel)', async () => {
    const gate = deferred();
    const r = rig({ backend: { script: [{ kind: 'error', error: fakeError('llm_signed_out'), wait: gate.promise }] } });
    const id = node();
    const ac = new AbortController();
    const p = run(r, id, { signal: ac.signal });
    await flush();
    ac.abort();
    gate.resolve();
    expect(await p).toMatchObject({ ok: false, outcome: 'paused', error: { code: 'llm_signed_out' } });
    expect(runs()[0]?.status).toBe('failed');
    expect(nodeRow(id).state).toBe('paused');
  });
});

describe('llm_run status set (02 D-3)', () => {
  it('is running | succeeded | failed | interrupted | cancelled', () => {
    expect(LLM_RUN_STATUSES).toEqual(['running', 'succeeded', 'failed', 'interrupted', 'cancelled']);
  });
});

describe('unexpected throws and early aborts', () => {
  it('a throwing buildContext fails the node (internal) and leaves no running row', async () => {
    const r = rig({ step: echo({ buildContext: () => { throw new Error('ctx boom'); } }) });
    const id = node();
    expect(await run(r, id)).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'internal', message: 'ctx boom' } });
    expect(nodeRow(id).state).toBe('failed');
    expect(runs().filter((x) => x.status === 'running')).toHaveLength(0);
  });

  it('a throwing postValidate closes the open run as failed and fails the node', async () => {
    const r = rig({ step: echo({ postValidate: () => { throw new Error('post boom'); } }), backend: { script: [{ kind: 'ok', output: good }] } });
    const id = node();
    expect(await run(r, id)).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'internal', message: 'post boom' } });
    expect(nodeRow(id).state).toBe('failed');
    expect(runs().map((x) => x.status)).toEqual(['failed']);
    expect(JSON.parse(String(runs()[0]?.error_json))).toMatchObject({ code: 'internal' });
  });

  it('a caller abort during buildContext interrupts the node before any backend call', async () => {
    const ac = new AbortController();
    const r = rig({
      step: echo({
        buildContext: async () => {
          await flush();
          ac.abort();
          return { user: 'u' };
        },
      }),
      backend: { script: [{ kind: 'ok', output: good }] },
    });
    const id = node();
    expect(await run(r, id, { signal: ac.signal })).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(nodeRow(id).state).toBe('interrupted');
    expect(r.backend.calls).toHaveLength(0);
    expect(runs()).toHaveLength(0);
  });
});

describe('concurrency (08 §6)', () => {
  it('runs at most llm.concurrency steps at once (V14-T09), read on every grant', async () => {
    let n = 3;
    const gates = [0, 1, 2, 3, 4].map(() => deferred());
    const r = rig({ concurrency: () => n, backend: { script: gates.map((g) => ({ kind: 'ok' as const, output: good, wait: g.promise })) } });
    const ps = gates.map((_, i) => r.runner.runStep({ project }, { stepId: 'test.echo', nodeId: node(), input: { text: `n${i}` } }));
    await flush();
    expect(r.backend.active).toBe(3);
    n = 1;
    gates[0]!.resolve();
    await flush();
    expect(r.backend.active).toBe(2);
    gates.forEach((g) => g.resolve());
    await Promise.all(ps);
  });
  it('runs at most 2 at once and starts the rest FIFO', async () => {
    const gates = [0, 1, 2, 3].map(() => deferred());
    const r = rig({ backend: { script: gates.map((g) => ({ kind: 'ok' as const, output: good, wait: g.promise })) } });
    const ps = gates.map((_, i) => r.runner.runStep({ project }, { stepId: 'test.echo', nodeId: node(), input: { text: `n${i}` } }));
    await flush();
    expect(r.backend.active).toBe(2);
    expect(r.backend.calls.map((c) => c.req?.user)).toEqual(['Say: n0', 'Say: n1']);
    gates[0]!.resolve();
    await flush();
    expect(r.backend.calls.map((c) => c.req?.user)).toEqual(['Say: n0', 'Say: n1', 'Say: n2']);
    gates[1]!.resolve();
    gates[2]!.resolve();
    await flush();
    gates[3]!.resolve();
    await Promise.all(ps);
    expect(r.backend.maxActive).toBe(2);
    expect(r.backend.calls.map((c) => c.req?.user)).toEqual(['Say: n0', 'Say: n1', 'Say: n2', 'Say: n3']);
  });

  it('honours the setting, clamped to 1-4', async () => {
    const gates = [0, 1, 2].map(() => deferred());
    const r = rig({ concurrency: () => 0, backend: { script: gates.map((g) => ({ kind: 'ok' as const, output: good, wait: g.promise })) } });
    const ps = gates.map(() => run(r, node()));
    await flush();
    expect(r.backend.active).toBe(1);
    gates.forEach((g) => g.resolve());
    await Promise.all(ps);
    expect(r.backend.maxActive).toBe(1);
  });

  it('a queued run aborted before it starts interrupts its node without a run row', async () => {
    const gate = deferred();
    const r = rig({ concurrency: () => 1, backend: { script: [{ kind: 'ok', output: good, wait: gate.promise }] } });
    const first = run(r, node());
    const ac = new AbortController();
    const second = node();
    const queued = run(r, second, { signal: ac.signal });
    await flush();
    ac.abort();
    expect(await queued).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(nodeRow(second).state).toBe('interrupted');
    expect(runs()).toHaveLength(1);
    gate.resolve();
    await first;
  });
});

describe('project close and reopen (Q-1-17)', () => {
  it('closing the project aborts in-flight runs; reopening leaves run and node interrupted', async () => {
    const r = rig({ backend: { script: [{ kind: 'hang' }] } });
    const detach = r.runner.attach(svc);
    const id = node();
    const p = run(r, id);
    await flush();
    svc.close(project.id);
    const got = await p;
    expect(got).toMatchObject({ ok: false, outcome: 'interrupted' });
    expect(r.backend.calls).toHaveLength(1);
    project = svc.open(project.id);
    expect(nodeRow(id).state).toBe('interrupted');
    expect(runs()[0]).toMatchObject({ status: 'interrupted' });
    expect(runs()[0]?.finished_at).not.toBeNull();
    detach();
  });
});

describe('run log (08 §11)', () => {
  it('writes system.md, prompt.md, events.ndjson, output.json and a capped, scrubbed stderr.txt', async () => {
    const r = rig({
      backend: {
        script: [
          {
            kind: 'ok',
            output: good,
            progress: [
              { kind: 'event', phase: 'tool', event: { type: 'tool_use', auth: 'Bearer abc.def-123' } },
              { kind: 'stderr', text: 'x'.repeat(STDERR_MAX_BYTES + 500) },
            ],
          },
        ],
      },
    });
    await run(r, node());
    const base = join(project.root, `context/runs/${String(runs()[0]?.id)}`);
    expect(readFileSync(join(base, 'system.md'), 'utf8')).toBe('Be helpful.');
    expect(readFileSync(join(base, 'prompt.md'), 'utf8')).toBe('Say: hi');
    const events = readFileSync(join(base, 'events.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as unknown);
    expect(events).toEqual([{ type: 'tool_use', auth: 'Bearer <REDACTED>' }]);
    expect(readFileSync(join(base, 'stderr.txt'), 'utf8')).toHaveLength(STDERR_MAX_BYTES);
    expect(readFileSync(join(base, 'output.json'), 'utf8')).toContain('"title": "T"');
  });
});

describe('RunLog bounds', () => {
  it('cuts stderr at 64 KB on append without splitting a multibyte character; bounds events', () => {
    const log = new RunLog(project.root, 'rl');
    log.stderr('a'.repeat(STDERR_MAX_BYTES - 1));
    log.stderr('€€'); // 3 bytes each: only 1 byte of room, so nothing of it may be written
    log.close();
    const text = readFileSync(join(project.root, 'context/runs/rl/stderr.txt'), 'utf8');
    expect(Buffer.byteLength(text)).toBe(STDERR_MAX_BYTES - 1);
    expect(text).not.toContain('\uFFFD');
    const log2 = new RunLog(project.root, 'rl2');
    const big = { x: 'y'.repeat(1024 * 1024) };
    for (let i = 0; i < 20; i++) log2.event(big);
    log2.close();
    const lines = readFileSync(join(project.root, 'context/runs/rl2/events.ndjson'), 'utf8').trim().split('\n');
    expect(lines.at(-1)).toBe('{"truncated":true}');
    expect(lines.length).toBeLessThan(10);
  });
});

describe('engine wiring (runner.module)', () => {
  it('provides llmRunner and sweeps running rows when a project opens', async () => {
    const { createEngine } = await import('../engine');
    const appDbModule = (await import('../app/app-db.module')).default;
    const projectModule = (await import('../project/project.module')).default;
    const llmModule = (await import('./llm.module')).default;
    const runnerModule = (await import('./runner.module')).default;
    const { defineModule } = await import('../modules');
    let services!: { runner: StepRunner; projects: ProjectService };
    const probe = defineModule({ id: 'probe', dependsOn: ['llm-runner'], init: (c) => void (services = { runner: c.get('llmRunner'), projects: c.get('projects') }) });
    const engine = await createEngine({
      paths: { userData: join(dir, 'ud2'), projectsRoot: join(dir, 'p2'), resources: dir, temp: dir, migrations },
      host: {
        process: { spawn: () => Promise.reject(new Error('no')) },
        clock: { now: () => now },
        timers: realTimers,
        transport: { onMessage: () => () => undefined, post: () => undefined, onReset: () => () => undefined },
      },
      boot: { devFlags: [], testMode: true },
      modules: [appDbModule, projectModule, llmModule, runnerModule, probe],
    });
    try {
      expect(services.runner.runStep).toBeTypeOf('function');
      const created = services.projects.create({ name: 'W', root: join(dir, 'p2', 'x') });
      const open = services.projects.open(created.id);
      open.db.sqlite.prepare("INSERT INTO llm_run (id, step, backend, status, started_at, attempt) VALUES ('orphan','s','b','running',1,1)").run();
      services.projects.close(created.id);
      const again = services.projects.open(created.id);
      expect(again.db.sqlite.prepare("SELECT status FROM llm_run WHERE id = 'orphan'").get()).toEqual({ status: 'interrupted' });
    } finally {
      await engine.stop();
    }
  });
});

describe('step registry', () => {
  it('rejects duplicate ids and ignores files without a step', () => {
    const a = echo();
    expect(buildStepRegistry({ './x.ts': {}, './a.ts': { step: a } }).list()).toHaveLength(1);
    expect(() => buildStepRegistry({ './a.ts': { step: a }, './b.ts': { step: echo() } })).toThrow('duplicate llm step id');
  });
});

describe('orphan pids (Q-1-103)', () => {
  it('ctx.onPid writes context/runs/<runId>/pid while the call runs and removes it when the run ends', async () => {
    const gate = deferred();
    const r = rig({ backend: { script: [{ kind: 'ok', output: good, wait: gate.promise }] } });
    const inner = r.backend.run.bind(r.backend);
    r.backend.run = (req, ctx) => {
      ctx.onPid?.(4242);
      return inner(req, ctx);
    };
    const id = node();
    const p = run(r, id);
    await flush();
    const [row] = runs();
    const file = join(project.root, 'context/runs', String(row!.id), 'pid');
    expect(readFileSync(file, 'utf8')).toBe('4242');
    gate.resolve();
    await p;
    expect(existsSync(file)).toBe(false);
  });

  const SESSION = '3f2b8c1e-9d4a-4e0b-8a57-1c6d2e9f0a11';
  const orphanRun = (id: string, pid: string | null, session: string | null = SESSION): void => {
    project.db.sqlite.prepare("INSERT INTO llm_run (id, step, backend, status, session_id, started_at, attempt) VALUES (?, 's', 'b', 'running', ?, 1, 1)").run(id, session);
    if (pid === null) return;
    mkdirSync(join(project.root, 'context/runs', id), { recursive: true });
    writeFileSync(join(project.root, 'context/runs', id, 'pid'), pid);
  };
  const status = (id: string) => (project.db.sqlite.prepare('SELECT status FROM llm_run WHERE id = ?').get(id) as { status: string }).status;
  /** `ps` stub: prints `psOut` and records the call. */
  const psRunner = (psOut: string, code = 0) => {
    const calls: { file: string; args: string[]; opts: unknown }[] = [];
    const process: ProcessRunner = { spawn: (file, args, opts) => (calls.push({ file, args, opts }), Promise.resolve({ code, signal: null, stdout: psOut, stderr: '' })) };
    return { process, calls };
  };
  const sweeper = (ps: ReturnType<typeof psRunner>, killed: number[], platform: NodeJS.Platform = 'linux', killPid: (pid: number) => void = (pid) => void killed.push(pid)) =>
    createStepRunner({ backend: () => createFakeBackend(), steps: buildStepRegistry({}), clock: { now: () => now }, timers: realTimers, killPid, process: ps.process, platform });

  it('kills a recorded pid only when ps shows the run session id (posix), after marking it interrupted', async () => {
    const killed: number[] = [];
    const ps = psRunner(`claude -p --session-id ${SESSION} --json-schema {}\n`);
    orphanRun('o1', '9001\n');
    orphanRun('o2', null);
    orphanRun('o3', 'not a number');
    const done = sweeper(ps, killed).sweepOrphans(project);
    expect(['o1', 'o2', 'o3'].map(status)).toEqual(['interrupted', 'interrupted', 'interrupted']); // marked synchronously
    await done;
    expect(ps.calls).toEqual([{ file: 'ps', args: ['-p', '9001', '-o', 'args='], opts: expect.anything() }]);
    expect(killed).toEqual([9001]);
  });

  it('a reused pid (ps shows another command or session) is not killed, the run is still interrupted', async () => {
    const killed: number[] = [];
    orphanRun('o5', '4242');
    await sweeper(psRunner('/usr/bin/vim notes.txt\n'), killed).sweepOrphans(project);
    expect(killed).toEqual([]);
    expect(status('o5')).toBe('interrupted');
    orphanRun('o6', '4243');
    await sweeper(psRunner('claude -p --session-id 99999999-9999-4999-8999-999999999999\n'), killed).sweepOrphans(project);
    orphanRun('o7', '4244');
    await sweeper(psRunner(''  , 1), killed).sweepOrphans(project); // ps: no such process
    orphanRun('o8', '4245', null); // no session recorded: cannot prove identity
    await sweeper(psRunner(`claude --session-id ${SESSION}`), killed).sweepOrphans(project);
    expect(killed).toEqual([]);
    expect(['o6', 'o7', 'o8'].map(status)).toEqual(['interrupted', 'interrupted', 'interrupted']);
  });

  it('win32: never kills and never runs ps; the run is only marked interrupted (identity check UNVERIFIED)', async () => {
    const killed: number[] = [];
    const ps = psRunner(`claude --session-id ${SESSION}`);
    orphanRun('o9', '5000');
    await sweeper(ps, killed, 'win32').sweepOrphans(project);
    expect(killed).toEqual([]);
    expect(ps.calls).toEqual([]);
    expect(status('o9')).toBe('interrupted');
  });

  it('a failing kill still leaves the run interrupted', async () => {
    orphanRun('o4', '77');
    await sweeper(psRunner(`claude --session-id ${SESSION}`), [], 'linux', () => { throw new Error('denied'); }).sweepOrphans(project);
    expect(status('o4')).toBe('interrupted');
  });

  it('killOrphanPid terminates a real live child and ignores a dead or invalid pid', async () => {
    const { spawn } = await import('node:child_process');
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
    const exited = new Promise<string | null>((res) => child.on('exit', (_c, sig) => res(sig)));
    killOrphanPid(child.pid!);
    // Windows reports no signal name for a forced kill (https://nodejs.org/api/process.html#signal-events).
    if (process.platform === 'win32') await exited;
    else await expect(exited).resolves.toBe('SIGKILL');
    expect(() => killOrphanPid(child.pid!)).not.toThrow(); // already gone
    expect(() => killOrphanPid(-5)).not.toThrow();
    expect(() => killOrphanPid(1)).not.toThrow();
  });
});

describe('step onSuccess hook (Q-1-111)', () => {
  const withHook = (onSuccess: NonNullable<AnyStep['onSuccess']>): AnyStep => echo({ onSuccess });
  const kv = () => project.db.sqlite.prepare("SELECT value_json AS v FROM kv WHERE key = 'hooked'").all() as { v: string }[];

  it('runs in the transaction that marks the run succeeded and the node ready', async () => {
    const seen: { node: string; run: string }[] = [];
    const r = rig({
      step: withHook((tx, output, env) => {
        tx.sqlite.prepare("INSERT INTO kv (key, value_json) VALUES ('hooked', ?)").run(JSON.stringify(output));
        seen.push({
          node: (tx.sqlite.prepare('SELECT state FROM node').all() as { state: string }[]).map((x) => x.state).join(','),
          run: (tx.sqlite.prepare('SELECT status FROM llm_run').get() as { status: string }).status,
        });
        expect(env.input).toEqual({ text: 'hi' });
        expect(env.now).toBe(now);
      }),
      backend: { script: [{ kind: 'ok', output: good }] },
    });
    const id = node();
    const readyWhenHookRows: number[] = [];
    project.events.on('node.upserted', (e) => void (e.data.state === 'ready' && readyWhenHookRows.push(kv().length)));
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: true });
    expect(seen).toEqual([{ node: 'working', run: 'succeeded' }]); // inside: run already marked, node not yet ready
    expect(nodeRow(id).state).toBe('ready');
    expect(readyWhenHookRows).toEqual([1]); // the data was committed when `ready` was announced
  });

  it('a throwing hook rolls everything back: run failed, node failed, no partial writes, no ready event', async () => {
    const r = rig({
      step: withHook((tx) => {
        tx.sqlite.prepare("INSERT INTO kv (key, value_json) VALUES ('hooked', '1')").run();
        throw new Error('disk full');
      }),
      backend: { script: [{ kind: 'ok', output: good }] },
    });
    const id = node();
    const states: unknown[] = [];
    project.events.on('node.upserted', (e) => void states.push(e.data.state));
    const got = await run(r, id);
    expect(got).toMatchObject({ ok: false, outcome: 'failed', error: { code: 'internal', message: 'disk full' } });
    expect(nodeRow(id).state).toBe('failed');
    expect(runs()).toMatchObject([{ status: 'failed' }]);
    expect(kv()).toEqual([]);
    expect(states).not.toContain('ready');
  });
});
