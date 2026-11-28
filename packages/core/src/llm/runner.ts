// Backend-agnostic step runner (08 "Responsibilities"): `llm_run` rows, capability matching, zod validation with one
// retry, error -> node state mapping, concurrency, timeouts and run logs. It never spawns a process or calls a vendor
// API: that is the backend's job (`LlmBackend.run`), selected from the registry by `settings.llm.default`.
//
// Contract with backends (1.21b implements `run()` against this):
//  * `run`/`continue` resolve with an `LlmResult` or reject. The runner validates `output` itself (zod + postValidate).
//  * Progress, via `ctx.onProgress`: `{kind:'event', phase?: string, event?: unknown}` -> the raw event goes to
//    `events.ndjson`, and `phase` (when `capabilities.streaming`) becomes the volatile `llm.progress`;
//    `{kind:'stderr', text: string}` -> `stderr.txt` (64 KB). Never put content in `phase`.
//  * A rejection goes through `backend.mapError`. Mapping to node state (09 "Error taxonomy", 08 §6):
//      llm_signed_out | llm_limit | llm_credit      -> run `failed`, node `paused`
//      network_unreachable | internal (crash)       -> run `interrupted`, node `interrupted`, never retried
//      aborted via `ctx.signal` (cancel, close)     -> run `cancelled`, node `interrupted`
//      the step timer firing (`ctx.signal` aborts)  -> run `failed` `llm_timeout`, node `failed`
//      anything else (llm_failed, llm_incompatible, ...) -> run `failed`, node `failed`
//      Backend unavailable (registry throws llm_not_installed) -> node `paused` with that code, no run row (Q-1-98).
//    An abort or the timer only decides the outcome when the rejection is generic (internal, network_unreachable,
//    llm_failed, llm_timeout); a specific error (llm_signed_out, llm_limit, ...) keeps its own mapping.
//  * `ctx.onPid(pid)`: a backend that starts a child process reports its pid; it is written to
//    `context/runs/<runId>/pid` (removed when the run ends) and the orphan sweep on project open kills it (Q-1-103).
//  * On abort the backend must stop its work and reject (kill the process, 08 §6 "Cancel / quit").
//  * `requires.files` is not checked against capabilities: a backend with `fileAccess: 'inline-only'` inlines the
//    attachments itself (08 "Capability matching"); steps always pass project-relative paths.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Event, KineError, LlmCapabilities, LlmRequest, LlmResult } from '@kine/schema';
import { ulid } from 'ulid';
import { transitionNode, type NodeEvent, type NodeState } from '../domain/node';
import { KineErrorException, kineError } from '../errors';
import type { EmitInput } from '../events/log';
import { NodeProcessRunner } from '../host/node-process';
import type { Clock, ProcessRunner, Timers } from '../host/ports';
import type { OpenProject, ProjectService } from '../project/service';
import type { LlmBackend, LlmProgress, LlmRunCtx } from './backend';
import { RunLog, runPidRelPath } from './run-log';
import { outputJsonSchema, type AnyStep } from './steps/define';
import type { StepRegistry } from './steps/registry';

/**
 * `llm_run.status` value set (closes 02 open item D-3). `running` is written when the call starts; every other value
 * is terminal. `cancelled` = stopped on purpose (abort signal, project close); `interrupted` = stopped by the world
 * (connection lost, crash, app quit/orphan sweep); `failed` = ended with an error, including auth/limit pauses.
 */
export const LLM_RUN_STATUSES = ['running', 'succeeded', 'failed', 'interrupted', 'cancelled'] as const;
export type LlmRunStatus = (typeof LLM_RUN_STATUSES)[number];

/** 08 §6: 2 concurrent backend calls, user setting 1-4. */
export const DEFAULT_CONCURRENCY = 2;
export const MIN_CONCURRENCY = 1;
export const MAX_CONCURRENCY = 4;

export interface RunStepCtx {
  project: OpenProject;
  /** Aborts the run (cancel): the node ends `interrupted`, the run `cancelled`. */
  signal?: AbortSignal;
  commandId?: string;
  clientId?: string;
}

export interface RunStepRequest {
  stepId: string;
  nodeId: string;
  input: unknown;
}

export type StepRunOutcome = 'failed' | 'paused' | 'interrupted' | 'rejected';

export type StepRunResult<O = unknown> =
  | { ok: true; runId: string; output: O; attempts: number }
  /** `rejected`: the step is unavailable (capability missing); nothing was written. */
  | { ok: false; outcome: StepRunOutcome; error: KineError; runId?: string };

export interface StepRunner {
  /** Never throws for run outcomes; throws `invalid_request` for an unknown step, bad input or unusable node. */
  runStep<O = unknown>(ctx: RunStepCtx, req: RunStepRequest): Promise<StepRunResult<O>>;
  /** Aborts every in-flight run of the project (it is closing or closed). Their writes are skipped. */
  cancelProject(projectId: string): void;
  /**
   * Marks `running` rows left by a previous session `interrupted` (08 §6 "Orphans"), synchronously. The returned
   * promise settles once leftover children were checked and killed (Q-1-108); it never rejects.
   */
  sweepOrphans(project: OpenProject): Promise<void>;
  /** Wires close -> cancel and open -> orphan sweep. Returns the detach function. */
  attach(projects: Pick<ProjectService, 'onOpened' | 'onClosed'>): () => void;
  dispose(): void;
}

export interface StepRunnerDeps {
  /** The selected backend (`settings.llm.default`); may throw `llm_not_installed`. */
  backend(): LlmBackend;
  steps: StepRegistry;
  clock: Clock;
  timers: Timers;
  /** Setting 1-4; default 2. */
  concurrency?(): number;
  newRunId?(): string;
  newSessionId?(): string;
  /** Kills a leftover child of an orphaned run (Q-1-103), after the identity check. Default: `killOrphanPid`. Must tolerate a dead pid. */
  killPid?(pid: number): void;
  /** Runs the posix `ps` identity check (Q-1-108). Default: a `NodeProcessRunner`. */
  process?: ProcessRunner;
  platform?: NodeJS.Platform;
}

/**
 * Orphan sweep kill (Q-1-103, 08 §6 "Orphans"), posix only: `process.kill`. A pid that is no longer alive is ignored.
 * The pid file is removed when a run ends normally, so only a run that was cut off (crash, quit) leaves one behind.
 * The caller has already proven the pid is still our `claude` (`isOurProcess`, Q-1-108).
 */
export function killOrphanPid(pid: number): void {
  if (!Number.isInteger(pid) || pid <= 1) return;
  try {
    process.kill(pid, 0); // alive?
    process.kill(pid, 'SIGKILL'); // its parent is gone and stdin is closed: nothing to wait for
  } catch {
    // already gone, or not ours to signal
  }
}

/**
 * Q-1-108: the OS may have reused the recorded pid, so it is killed only when `ps -p <pid> -o args=` (argv array,
 * no shell) shows the run's `--session-id` UUID, which Kine generated (08 §4). Windows: never killed; the identity
 * check there is UNVERIFIED, so the run is only marked interrupted and an orphan may live until its own exit.
 */
export async function isOurProcess(runner: ProcessRunner, pid: number, sessionId: string | null): Promise<boolean> {
  if (sessionId === null || sessionId === '') return false;
  try {
    const r = await runner.spawn('ps', ['-p', String(pid), '-o', 'args='], { timeoutMs: 5000 });
    return r.code === 0 && r.stdout.includes(sessionId);
  } catch {
    return false;
  }
}

function readPid(root: string, runId: string): number | null {
  try {
    const n = Number(readFileSync(join(root, runPidRelPath(runId)), 'utf8').trim());
    return Number.isInteger(n) && n > 1 ? n : null;
  } catch {
    return null;
  }
}

const clampConcurrency = (n: number): number => Math.min(MAX_CONCURRENCY, Math.max(MIN_CONCURRENCY, Math.trunc(n)));

/** FIFO limiter: waiters are granted in arrival order; an aborted waiter leaves the queue. */
class FifoLimiter {
  private active = 0;
  private readonly queue: { grant(): void }[] = [];
  constructor(private readonly limit: () => number) {}

  acquire(signal: AbortSignal): Promise<() => void> {
    return new Promise((resolve, reject) => {
      const entry = {
        grant: () => {
          signal.removeEventListener('abort', onAbort);
          this.active++;
          resolve(() => {
            this.active--;
            this.drain();
          });
        },
      };
      const onAbort = (): void => {
        const i = this.queue.indexOf(entry);
        if (i >= 0) this.queue.splice(i, 1);
        reject(new DOMException('aborted', 'AbortError'));
      };
      if (signal.aborted) return onAbort();
      signal.addEventListener('abort', onAbort, { once: true });
      this.queue.push(entry);
      this.drain();
    });
  }

  private drain(): void {
    while (this.queue.length > 0 && this.active < clampConcurrency(this.limit())) this.queue.shift()!.grant();
  }
}

function issuesOf(err: { issues: readonly { path: PropertyKey[]; message: string }[] }): string[] {
  return err.issues.map((i) => (i.path.length > 0 ? `${i.path.map(String).join('.')}: ${i.message}` : i.message));
}

/** 08 §5 retry text: only the issues. */
export const retryMessage = (issues: string[]): string =>
  `Your previous output failed validation: ${issues.join('; ')}; return the corrected object`;

/** Rejections an abort or the step timer can explain. */
const GENERIC_CODES: ReadonlySet<string> = new Set(['internal', 'network_unreachable', 'llm_failed', 'llm_timeout']);

const hashInput = (input: unknown): string => createHash('sha256').update(JSON.stringify(input) ?? 'null').digest('hex');

interface Terminal {
  run: LlmRunStatus;
  node: NodeEvent;
  outcome: StepRunOutcome;
  error: KineError;
  /** Node `state_reason` (null when the node reaches `ready`). */
  reason: { code: string; message: string; retryable: boolean };
}

function classify(err: KineError, cause: 'timeout' | 'abort' | 'error', now: number): Terminal {
  if (cause === 'abort') {
    const error: KineError = { code: 'internal', message: 'Interrupted: cancelled', retryable: true, scope: 'llm', at: now };
    return { run: 'cancelled', node: 'interrupted', outcome: 'interrupted', error, reason: { code: 'interrupted', message: error.message, retryable: true } };
  }
  if (cause === 'timeout') {
    const error: KineError = { code: 'llm_timeout', message: 'The AI assistant took too long', retryable: true, scope: 'llm', at: now };
    return { run: 'failed', node: 'failed', outcome: 'failed', error, reason: { code: error.code, message: error.message, retryable: true } };
  }
  switch (err.code) {
    case 'llm_signed_out':
    case 'llm_limit':
    case 'llm_credit':
      return { run: 'failed', node: 'paused', outcome: 'paused', error: err, reason: { code: err.code, message: err.message, retryable: err.retryable } };
    case 'network_unreachable':
    case 'internal': {
      const message = err.code === 'network_unreachable' ? 'Interrupted: connection lost' : 'Interrupted: the AI assistant stopped unexpectedly';
      return { run: 'interrupted', node: 'interrupted', outcome: 'interrupted', error: err, reason: { code: 'interrupted', message, retryable: true } };
    }
    default:
      return { run: 'failed', node: 'failed', outcome: 'failed', error: err, reason: { code: err.code, message: err.message, retryable: err.retryable } };
  }
}

interface Flight {
  controller: AbortController;
  closed: boolean;
}

export function createStepRunner(deps: StepRunnerDeps): StepRunner {
  const limiter = new FifoLimiter(() => deps.concurrency?.() ?? DEFAULT_CONCURRENCY);
  const flights = new Map<string, Set<Flight>>();
  const newRunId = deps.newRunId ?? ulid;
  const newSessionId = deps.newSessionId ?? randomUUID;
  let detach: (() => void) | undefined;

  const startEvent: Partial<Record<NodeState, NodeEvent>> = {
    preparing: 'work_started',
    paused: 'resumed',
    failed: 'retry',
    interrupted: 'retry',
    ready: 'regenerate',
  };

  /** One transaction: `fn` writes through tx and returns events to stage. */
  function write(ctx: RunStepCtx, fn: (tx: Parameters<Parameters<OpenProject['tx']>[0]>[0], emit: (e: EmitInput[]) => Event[]) => void): void {
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), ...(ctx.clientId !== undefined ? { clientId: ctx.clientId } : {}) };
    ctx.project.tx((tx) => fn(tx, (e) => ctx.project.events.emit(e, emitCtx)));
  }

  function setNode(ctx: RunStepCtx, nodeId: string, event: NodeEvent, reason: Terminal['reason'] | null): void {
    write(ctx, (tx, emit) => {
      const row = tx.sqlite.prepare('SELECT state FROM node WHERE id = ?').get(nodeId) as { state: NodeState } | undefined;
      if (row === undefined) return;
      const t = transitionNode(row.state, event);
      if (!t.ok) return; // changed under us (relaunch hook, deletion): leave it
      const at = deps.clock.now();
      tx.sqlite.prepare('UPDATE node SET state = ?, state_reason_json = ?, updated_at = ? WHERE id = ?').run(t.state, reason === null ? null : JSON.stringify(reason), at, nodeId);
      emit([{ type: 'node.upserted', entityId: nodeId, data: { state: t.state, state_reason: reason, updated_at: at } }]);
    });
  }

  async function runStep<O>(ctx: RunStepCtx, req: RunStepRequest): Promise<StepRunResult<O>> {
    const step: AnyStep = deps.steps.get(req.stepId);
    const parsedInput = step.input.safeParse(req.input);
    if (!parsedInput.success) {
      throw kineError('invalid_request', `invalid input for step ${step.id}: ${issuesOf(parsedInput.error).join('; ')}`, { scope: 'llm', at: deps.clock.now() });
    }
    const input: unknown = parsedInput.data;
    const { project } = ctx;
    const node = project.db.sqlite.prepare('SELECT state FROM node WHERE id = ?').get(req.nodeId) as { state: NodeState } | undefined;
    if (node === undefined) throw kineError('invalid_request', `unknown node ${req.nodeId}`, { scope: 'llm', at: deps.clock.now() });
    const begin = startEvent[node.state];
    if (begin === undefined) throw kineError('invalid_request', `node ${req.nodeId} is ${node.state}: it cannot start work`, { scope: 'llm', at: deps.clock.now() });

    let backend: LlmBackend;
    try {
      backend = deps.backend();
    } catch (e) {
      const error = e instanceof KineErrorException ? e.kine : kineError('internal', String(e), { scope: 'llm', at: deps.clock.now() }).kine;
      // Q-1-98 (08 §1): nodes using an unavailable backend pause until the backend is back.
      setNode(ctx, req.nodeId, begin, null);
      setNode(ctx, req.nodeId, 'paused', { code: error.code, message: error.message, retryable: error.retryable });
      return { ok: false, outcome: 'paused', error };
    }
    const caps = await backend.capabilities();
    if (step.requires.vision === true && !caps.vision) {
      const error: KineError = { code: 'llm_capability_missing', message: `Not supported by ${backend.displayName}`, retryable: false, scope: 'llm', at: deps.clock.now() };
      return { ok: false, outcome: 'rejected', error };
    }

    // Node-first (04 §2): `working` is persisted before the call is queued.
    setNode(ctx, req.nodeId, begin, null);
    const flight: Flight = { controller: new AbortController(), closed: false };
    let set = flights.get(project.id);
    if (set === undefined) flights.set(project.id, (set = new Set()));
    set.add(flight);
    const onCallerAbort = (): void => flight.controller.abort();
    if (ctx.signal?.aborted === true) flight.controller.abort();
    else ctx.signal?.addEventListener('abort', onCallerAbort, { once: true });

    const finishNode = (t: Terminal): void => {
      if (flight.closed) return;
      try {
        setNode(ctx, req.nodeId, t.node, t.reason);
      } catch {
        // the project went away under us; the next open reconciles
      }
    };
    try {
      let release: () => void;
      try {
        release = await limiter.acquire(flight.controller.signal);
      } catch {
        const t = classify(kineError('internal', 'aborted').kine, 'abort', deps.clock.now());
        finishNode(t);
        return { ok: false, outcome: t.outcome, error: t.error };
      }
      try {
        return await execute<O>(ctx, req, step, input, backend, caps, flight, finishNode);
      } catch (e) {
        // Unexpected throw (buildContext, postValidate, DB write): end the open run and the node, never leave `running`.
        const error: KineError = { code: 'internal', message: e instanceof Error ? e.message : String(e), retryable: false, scope: 'llm', at: deps.clock.now() };
        if (!flight.closed) {
          try {
            const at = deps.clock.now();
            write(ctx, (tx, emit) => {
              const open = tx.sqlite.prepare("SELECT id FROM llm_run WHERE node_id = ? AND status = 'running'").all(req.nodeId) as { id: string }[];
              for (const { id } of open) {
                tx.sqlite.prepare("UPDATE llm_run SET status = 'failed', error_json = ?, finished_at = ? WHERE id = ?").run(JSON.stringify(error), at, id);
                emit([{ type: 'llm.run.updated', entityId: id, data: { status: 'failed', error, finished_at: at } }]);
              }
            });
          } catch {
            // the project is going away; the next open's orphan sweep reconciles
          }
        }
        finishNode({ run: 'failed', node: 'failed', outcome: 'failed', error, reason: { code: error.code, message: error.message, retryable: false } });
        return { ok: false, outcome: 'failed', error };
      } finally {
        release();
      }
    } finally {
      ctx.signal?.removeEventListener('abort', onCallerAbort);
      set.delete(flight);
      if (set.size === 0) flights.delete(project.id);
    }
  }

  async function execute<O>(
    ctx: RunStepCtx,
    req: RunStepRequest,
    step: AnyStep,
    input: unknown,
    backend: LlmBackend,
    caps: LlmCapabilities,
    flight: Flight,
    finishNode: (t: Terminal) => void,
  ): Promise<StepRunResult<O>> {
    const { project } = ctx;
    const schema = outputJsonSchema(step);
    const context = await step.buildContext(input, { projectRoot: project.root });
    const abortedResult = (): StepRunResult<O> => {
      const t = classify(kineError('internal', 'aborted').kine, 'abort', deps.clock.now());
      finishNode(t);
      return { ok: false, outcome: t.outcome, error: t.error };
    };
    let system: string = step.instructions;
    if (caps.structuredOutput !== 'native-schema') {
      system += `\n\nReturn only a JSON object that matches this JSON Schema:\n${JSON.stringify(schema, null, 2)}`;
    }
    const inputHash = hashInput(input);
    const base = {
      stepId: step.id,
      system,
      attachments: context.attachments ?? [],
      outputSchema: schema,
      workingDir: project.root,
      timeoutMs: step.timeoutMs,
      maxTurns: step.maxTurns,
      ...(caps.effortLevels?.includes(step.effort) ? { effort: step.effort } : {}),
    } satisfies Omit<LlmRequest, 'runId' | 'sessionId' | 'user'>;

    const live = (): boolean => !flight.closed;

    let attempt = 1;
    let user = context.user;
    let continueWith: { session: string; message: string } | undefined;
    let sessionId = newSessionId();

    for (;;) {
      if (flight.controller.signal.aborted) return abortedResult();
      const runId = newRunId();
      const startedAt = deps.clock.now();
      const prompt = continueWith?.message ?? user;
      const log = new RunLog(project.root, runId);
      log.writeInputs(system, prompt);
      write(ctx, (tx, emit) => {
        tx.sqlite
          .prepare('INSERT INTO llm_run (id, node_id, step, backend, status, input_hash, session_id, started_at, attempt) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(runId, req.nodeId, step.id, backend.id, 'running', inputHash, continueWith?.session ?? sessionId, startedAt, attempt);
        emit([{ type: 'llm.run.updated', entityId: runId, data: { node_id: req.nodeId, step: step.id, backend: backend.id, status: 'running', error: null, started_at: startedAt, finished_at: null } }]);
      });

      // One controller per call: cancel/close from the flight, or this call's own timer.
      const call = new AbortController();
      const relay = (): void => call.abort();
      flight.controller.signal.addEventListener('abort', relay, { once: true });
      if (flight.controller.signal.aborted) call.abort(); // an abort that landed before the listener existed
      let timedOut = false;
      const timer = deps.timers.setTimeout(() => {
        timedOut = true;
        call.abort();
      }, step.timeoutMs);
      const runCtx: LlmRunCtx = {
        signal: call.signal,
        onPid: (pid: number) => log.pid(pid),
        onProgress: (p: LlmProgress) => {
          if (p.kind === 'stderr' && typeof p.text === 'string') log.stderr(p.text);
          else if (p.kind === 'event') {
            if (p.event !== undefined) log.event(p.event);
            if (typeof p.phase === 'string' && caps.streaming && live()) project.events.emitVolatile('llm.progress', runId, { runId, phase: p.phase });
          }
        },
      };

      let result: LlmResult | undefined;
      let failure: KineError | undefined;
      try {
        result =
          continueWith !== undefined && backend.continue !== undefined
            ? await backend.continue(continueWith.session, continueWith.message, runCtx)
            : await backend.run({ ...base, runId, sessionId, user: prompt }, runCtx);
      } catch (e) {
        try {
          failure = backend.mapError(e);
        } catch {
          failure = kineError('internal', e instanceof Error ? e.message : String(e), { scope: 'llm', at: deps.clock.now() }).kine;
        }
      } finally {
        deps.timers.clearTimeout(timer);
        flight.controller.signal.removeEventListener('abort', relay);
      }

      const finishedAt = deps.clock.now();
      const closeRow = (status: LlmRunStatus, fields: { error?: KineError; result?: LlmResult; relPath?: string }): void => {
        log.close();
        if (!live()) return;
        write(ctx, (tx, emit) => {
          tx.sqlite
            .prepare(
              'UPDATE llm_run SET status = ?, backend_version = ?, model = ?, session_id = COALESCE(?, session_id), result_rel_path = ?, error_json = ?, cost_estimate_usd = ?, finished_at = ? WHERE id = ?',
            )
            .run(
              status,
              fields.result?.backendVersion ?? null,
              fields.result?.model ?? null,
              fields.result?.session ?? null,
              fields.relPath ?? null,
              fields.error === undefined ? null : JSON.stringify(fields.error),
              fields.result?.costEstimateUsd ?? null,
              finishedAt,
              runId,
            );
          emit([{ type: 'llm.run.updated', entityId: runId, data: { status, error: fields.error ?? null, finished_at: finishedAt } }]);
        });
      };

      if (failure !== undefined || result === undefined) {
        // An abort/timeout explains only a generic rejection; a specific backend error keeps its own meaning.
        const generic = failure === undefined || GENERIC_CODES.has(failure.code);
        const cause = !generic ? 'error' : timedOut ? 'timeout' : flight.controller.signal.aborted ? 'abort' : 'error';
        const t = classify(failure ?? kineError('internal', 'no result').kine, cause, finishedAt);
        closeRow(t.run, { error: t.error });
        finishNode(t);
        return { ok: false, outcome: t.outcome, error: t.error, runId };
      }

      // Validation is always the runner's (08 "Capability matching"): zod, then the step's own checks.
      const relPath = log.writeOutput(result.output);
      const parsed = step.output.safeParse(result.output);
      const post: string[] = parsed.success ? (step.postValidate?.(parsed.data, input) ?? []) : [];
      const issues = parsed.success ? post : issuesOf(parsed.error);
      if (parsed.success && issues.length === 0) {
        // One transaction: run row, the step's own writes (`onSuccess`, Q-1-111) and node -> ready commit together.
        // A throw rolls all of it back and reaches the unexpected-throw handler in runStep (run + node `failed`).
        // A closed project skips the writes: the next open reconciles and the user retries.
        if (live()) {
          project.tx((tx) => {
            closeRow('succeeded', { result, ...(relPath !== undefined ? { relPath } : {}) });
            step.onSuccess?.(tx, parsed.data, { project, now: finishedAt, input });
            setNode(ctx, req.nodeId, 'done', null);
          });
        } else log.close();
        return { ok: true, runId, output: parsed.data as O, attempts: attempt };
      }

      const invalid: KineError = {
        code: 'llm_invalid_output',
        message: `Output failed validation: ${issues.join('; ')}`,
        retryable: true,
        scope: 'llm',
        attempt,
        at: finishedAt,
      };
      closeRow('failed', { error: invalid, result, ...(relPath !== undefined ? { relPath } : {}) });
      if (attempt >= 2) {
        const t: Terminal = { run: 'failed', node: 'failed', outcome: 'failed', error: invalid, reason: { code: invalid.code, message: invalid.message, retryable: true } };
        finishNode(t);
        return { ok: false, outcome: 'failed', error: invalid, runId };
      }
      // Retry once (08 §5): `continue` with only the issues when the backend has sessions, else a fresh run with them appended.
      attempt++;
      const message = retryMessage(issues);
      if (caps.sessions && backend.continue !== undefined && result.session !== undefined) {
        continueWith = { session: result.session, message };
      } else {
        continueWith = undefined;
        user = `${context.user}\n\n${message}`;
        sessionId = newSessionId();
      }
    }
  }

  function sweepOrphans(project: OpenProject): Promise<void> {
    // The session id was stored on the row before the child was spawned (08 §4), so it needs no second record.
    const rows = project.db.sqlite.prepare("SELECT id, session_id FROM llm_run WHERE status = 'running'").all() as { id: string; session_id: string | null }[];
    if (rows.length === 0) return Promise.resolve();
    const at = deps.clock.now();
    const error: KineError = { code: 'internal', message: 'Interrupted: Kine was closed before the run finished', retryable: true, scope: 'llm', at };
    const kill = deps.killPid ?? killOrphanPid;
    const platform = deps.platform ?? process.platform;
    const pids = platform === 'win32' ? [] : rows.flatMap((r) => { const pid = readPid(project.root, r.id); return pid === null ? [] : [{ pid, session: r.session_id }]; });
    project.tx((tx) => {
      const upd = tx.sqlite.prepare("UPDATE llm_run SET status = 'interrupted', error_json = ?, finished_at = ? WHERE id = ?");
      for (const { id } of rows) upd.run(JSON.stringify(error), at, id);
      project.events.emit(rows.map(({ id }) => ({ type: 'llm.run.updated' as const, entityId: id, data: { status: 'interrupted', error, finished_at: at } })));
    });
    if (pids.length === 0) return Promise.resolve();
    const runner = deps.process ?? new NodeProcessRunner();
    return Promise.all(
      pids.map(async ({ pid, session }) => {
        try {
          if (await isOurProcess(runner, pid, session)) kill(pid);
        } catch {
          // best effort: the run is already marked interrupted
        }
      }),
    ).then(() => undefined);
  }

  function cancelProject(projectId: string): void {
    for (const f of flights.get(projectId) ?? []) {
      f.closed = true;
      f.controller.abort();
    }
  }

  return {
    runStep,
    cancelProject,
    sweepOrphans,
    attach(projects) {
      const offClosed = projects.onClosed((id) => cancelProject(id));
      const offOpened = projects.onOpened((p) => void sweepOrphans(p));
      detach = () => {
        offClosed();
        offOpened();
      };
      return detach;
    },
    dispose() {
      detach?.();
      for (const id of [...flights.keys()]) cancelProject(id);
    },
  };
}
