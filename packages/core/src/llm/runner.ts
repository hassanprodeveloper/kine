// Backend-agnostic step runner (08 "Responsibilities"): `llm_run` rows, capability matching, zod validation with one
// retry, error -> node state mapping, concurrency, timeouts and run logs. It never spawns a process or calls a vendor
// API: that is the backend's job (`LlmBackend.run`), selected from the registry: a `film` step by its film's brain (`brain_json.backend`), `studio`/`app` by `settings.llm.default`.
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
import { LESSONS_HEADING, filmPreamble } from './context/film-context';
import { lessonsFor, type LessonsForKey } from '../lessons/lessons-for';
import { readBrain } from './brain/film-brain';
import { appendTurn } from './brain/journal';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Event, KineError, LlmCapabilities, LlmRequest, LlmResult, LlmUsageLimits } from '@kine/schema';
import { ulid } from 'ulid';
import { transitionNode, type NodeEvent, type NodeState } from '../domain/node';
import { KineErrorException, kineError } from '../errors';
import type { EmitInput } from '../events/log';
import { NodeProcessRunner } from '../host/node-process';
import type { Clock, ProcessRunner, Timers } from '../host/ports';
import type { OpenProject, ProjectService } from '../project/service';
import type { LlmBackend, LlmBackendId, LlmProgress, LlmRunCtx } from './backend';
import { skillsJson, type ResolvedSkill } from '../skills/resolve';
import { RunLog, runPidRelPath } from './run-log';
import { BRAIN_TOKEN_CAP, WARM_MODE_ON, contextModeFor } from './brain/warm-gate';
import { buildPack } from './brain/pack';
import { buildTranscript, switchedFrom, transcriptBudget } from './brain/transcript';
import { createFilmSessions, type PreparedTurn } from './brain/session';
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
  /** Whose saved skill selection applies (11 §5): the scene for scene steps. Default: `nodeId`. */
  skillsTargetId?: string;
  /** DL-100 (4): the generation key whose approved lessons join the preamble; `false` = none and record `[]`; absent = a step without a generation key. */
  lessons?: LessonsForKey | false;
}

/** `runChunks` (Q-1-114): one step run over several inputs for ONE node, merged and persisted once. */
export interface RunChunksRequest<I = unknown, O = unknown> {
  stepId: string;
  nodeId: string;
  /** Whose saved skill selection applies (11 §5). Default: `nodeId`. */
  skillsTargetId?: string;
  /** One backend call per input, through the same FIFO queue as `runStep`. */
  inputs: I[];
  /** Combines the chunk outputs (in input order) into the one output `onSuccess` persists. */
  merge(outputs: O[]): O;
}

export type StepRunOutcome = 'failed' | 'paused' | 'interrupted' | 'rejected';

export type StepRunResult<O = unknown> =
  /** `runId` is absent for a chunked run (`runChunks`): it has one run per chunk. */
  | { ok: true; runId?: string; output: O; attempts: number }
  /** `rejected`: the step is unavailable (capability missing); nothing was written. */
  | { ok: false; outcome: StepRunOutcome; error: KineError; runId?: string };

export interface StepRunner {
  /** Never throws for run outcomes; throws `invalid_request` for an unknown step, bad input or unusable node. */
  runStep<O = unknown>(ctx: RunStepCtx, req: RunStepRequest): Promise<StepRunResult<O>>;
  /**
   * Chunked run (Q-1-114, DL-27): the node goes `working` once, the chunks run through the 2-process queue, and only
   * when ALL succeed does `merge` + the step's `onSuccess` + node `ready` commit in one transaction. The first failed
   * chunk fails the node (reason "chunk k/n: ..."); the others are aborted. On Retry a chunk that already has a
   * succeeded run of the same node and `input_hash` is not run again: its `output.json` is reused.
   */
  runChunks<I = unknown, O = unknown>(ctx: RunStepCtx, req: RunChunksRequest<I, O>): Promise<StepRunResult<O>>;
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
  /** The backend with this id, or the default (`settings.llm.default`) when `id` is undefined; may throw `llm_not_installed`. */
  backend(id?: LlmBackendId): LlmBackend;
  steps: StepRegistry;
  clock: Clock;
  timers: Timers;
  /** Setting 1-4; default 2. */
  concurrency?(): number;
  newRunId?(): string;
  newSessionId?(): string;
  /** FB-R4: whether warm (`session`) mode is open. Default: `WARM_MODE_ON`. Tests open it. */
  warmMode?(): boolean;
  /** Token cap of a warm session (spec 18 §4.7). Default: `BRAIN_TOKEN_CAP`. */
  tokenCap?(): number | null;
  /** Kills a leftover child of an orphaned run (Q-1-103), after the identity check. Default: `killOrphanPid`. Must tolerate a dead pid. */
  killPid?(pid: number): void;
  /** Runs the posix `ps` identity check (Q-1-108). Default: a `NodeProcessRunner`. */
  process?: ProcessRunner;
  platform?: NodeJS.Platform;
  /** PL-51: enabled app-wide model lessons for a model; read only when the film opted in (`settings.lessons.useAppLessons`). */
  appLessons?(modelId: string): { id: string; text: string }[];
  /** A backend error ended a run (not a cancel or timeout): lets the status bar follow what the run saw (llm_signed_out ...). */
  onBackendError?(error: KineError): void;
  /** DL-81: a run's backend reported a usage reading. */
  onUsageLimits?(limits: LlmUsageLimits): void;
  /** The skills a step run gets: the saved selection for (node, step), resolved (11 §5). Default: none. */
  skills?(project: OpenProject, nodeId: string, stepId: string): ResolvedSkill[];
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
  const sessions = createFilmSessions({ clock: deps.clock, newSessionId });
  const warmOn = (): boolean => deps.warmMode?.() ?? WARM_MODE_ON;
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

  interface Work {
    backend: LlmBackend;
    caps: LlmCapabilities;
    flight: Flight;
    /** The node event that started this work (`work_started`, `retry`, `resumed`, `regenerate`). */
    begin: NodeEvent;
    /** Unregisters the flight and the caller-abort listener. */
    release(): void;
  }

  /**
   * Shared start of `runStep` and `runChunks`: node check, backend and capability check, node-first transition
   * (04 §2) and the flight with its abort wiring. `early` = the work did not start (paused / rejected).
   */
  async function beginWork(ctx: RunStepCtx, step: AnyStep, nodeId: string): Promise<{ early: StepRunResult } | { work: Work }> {
    const { project } = ctx;
    const node = project.db.sqlite.prepare('SELECT state FROM node WHERE id = ?').get(nodeId) as { state: NodeState } | undefined;
    if (node === undefined) throw kineError('invalid_request', `unknown node ${nodeId}`, { scope: 'llm', at: deps.clock.now() });
    const begin = startEvent[node.state];
    if (begin === undefined) throw kineError('invalid_request', `node ${nodeId} is ${node.state}: it cannot start work`, { scope: 'llm', at: deps.clock.now() });

    let backend: LlmBackend;
    try {
      backend = deps.backend(step.scope === 'film' ? readBrain(project.db.sqlite).backend : undefined);
    } catch (e) {
      const error = e instanceof KineErrorException ? e.kine : kineError('internal', String(e), { scope: 'llm', at: deps.clock.now() }).kine;
      // Q-1-98 (08 §1): nodes using an unavailable backend pause until the backend is back.
      setNode(ctx, nodeId, begin, null);
      setNode(ctx, nodeId, 'paused', { code: error.code, message: error.message, retryable: error.retryable });
      return { early: { ok: false, outcome: 'paused', error } };
    }
    const caps = await backend.capabilities();
    if (step.requires.vision === true && !caps.vision) {
      const error: KineError = { code: 'llm_capability_missing', message: `Not supported by ${backend.displayName}`, retryable: false, scope: 'llm', at: deps.clock.now() };
      return { early: { ok: false, outcome: 'rejected', error } };
    }

    // Node-first (04 §2): `working` is persisted before the call is queued.
    setNode(ctx, nodeId, begin, null);
    const flight: Flight = { controller: new AbortController(), closed: false };
    let set = flights.get(project.id);
    if (set === undefined) flights.set(project.id, (set = new Set()));
    const bucket = set;
    bucket.add(flight);
    const onCallerAbort = (): void => flight.controller.abort();
    if (ctx.signal?.aborted === true) flight.controller.abort();
    else ctx.signal?.addEventListener('abort', onCallerAbort, { once: true });
    return {
      work: {
        backend,
        caps,
        flight,
        begin,
        release() {
          ctx.signal?.removeEventListener('abort', onCallerAbort);
          bucket.delete(flight);
          if (bucket.size === 0) flights.delete(project.id);
        },
      },
    };
  }

  /**
   * The unexpected-throw handler (buildContext, postValidate, DB write): marks open `running` rows of the node
   * `failed`. `onlyRuns` limits it to the failing chunk's own rows, so sibling chunks that are being aborted keep
   * their `cancelled` status.
   */
  function failOpenRuns(ctx: RunStepCtx, flight: Flight, nodeId: string, error: KineError, onlyRuns?: ReadonlySet<string>): void {
    if (flight.closed) return;
    try {
      const at = deps.clock.now();
      write(ctx, (tx, emit) => {
        const open = (tx.sqlite.prepare("SELECT id FROM llm_run WHERE node_id = ? AND status = 'running'").all(nodeId) as { id: string }[]).filter(({ id }) => onlyRuns === undefined || onlyRuns.has(id));
        for (const { id } of open) {
          tx.sqlite.prepare("UPDATE llm_run SET status = 'failed', error_json = ?, finished_at = ? WHERE id = ?").run(JSON.stringify(error), at, id);
          emit([{ type: 'llm.run.updated', entityId: id, data: { status: 'failed', error, finished_at: at } }]);
        }
      });
    } catch {
      // the project is going away; the next open's orphan sweep reconciles
    }
  }

  async function runStep<O>(ctx: RunStepCtx, req: RunStepRequest): Promise<StepRunResult<O>> {
    const step: AnyStep = deps.steps.get(req.stepId);
    const parsedInput = step.input.safeParse(req.input);
    if (!parsedInput.success) {
      throw kineError('invalid_request', `invalid input for step ${step.id}: ${issuesOf(parsedInput.error).join('; ')}`, { scope: 'llm', at: deps.clock.now() });
    }
    const input: unknown = parsedInput.data;
    const began = await beginWork(ctx, step, req.nodeId);
    if ('early' in began) return began.early as StepRunResult<O>;
    const { backend, caps, flight, release: endFlight } = began.work;

    const finishNode = (t: Terminal): void => {
      if (flight.closed) return;
      try {
        setNode(ctx, req.nodeId, t.node, t.reason);
      } catch {
        // the project went away under us; the next open reconciles
      }
    };
    try {
      // Spec 18 §4.5: a turn of the film session takes the film lock BEFORE the limiter slot; every other mode skips it.
      let unlock: () => void = () => undefined;
      let release: () => void;
      try {
        if (contextModeFor(step, caps, { chunk: false, warm: warmOn() }) === 'session') unlock = await sessions.lock(ctx.project.id, flight.controller.signal);
        try {
          release = await limiter.acquire(flight.controller.signal);
        } catch (e) {
          unlock();
          throw e;
        }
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
        failOpenRuns(ctx, flight, req.nodeId, error);
        finishNode({ run: 'failed', node: 'failed', outcome: 'failed', error, reason: { code: error.code, message: error.message, retryable: false } });
        return { ok: false, outcome: 'failed', error };
      } finally {
        release();
        unlock();
      }
    } finally {
      endFlight();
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
    chunk?: { index: number; total: number; /** Run ids this chunk opened. */ runs: Set<string> },
  ): Promise<StepRunResult<O>> {
    const { project } = ctx;
    const appLessonsFor = (p: OpenProject, modelId: string | null): { id: string; text: string }[] => {
      if (deps.appLessons === undefined || modelId === null) return [];
      const row = p.db.sqlite.prepare('SELECT settings_json AS s FROM project').get() as { s: string } | undefined;
      const on = row !== undefined && (JSON.parse(row.s) as { lessons?: { useAppLessons?: boolean } }).lessons?.useAppLessons === true;
      return on ? deps.appLessons(modelId) : [];
    };
    const schema = outputJsonSchema(step);
    const built = await step.buildContext(input, { projectRoot: project.root });
    // DL-97 (5): the runner, not the step, prepends the film preamble, so the run log's prompt records it.
    const applied = step.scope === 'film' && req.lessons !== undefined && req.lessons !== false ? lessonsFor(project.db.sqlite, req.lessons, appLessonsFor(project, req.lessons.modelId)) : [];
    const lessonsRecord = req.lessons === undefined ? null : JSON.stringify(applied.map((l) => l.id));
    const preamble = step.scope === 'film' ? filmPreamble(project, { sceneId: req.skillsTargetId ?? req.nodeId, lessons: applied.map((l) => l.text) }) : '';
    const context = preamble === '' ? built : { ...built, user: `${preamble}\n\n${built.user}` };
    const abortedResult = (): StepRunResult<O> => {
      const t = classify(kineError('internal', 'aborted').kine, 'abort', deps.clock.now());
      finishNode(t);
      return { ok: false, outcome: t.outcome, error: t.error };
    };
    // FB2-T03 (spec 18 §4.3): `replay` until FB0-T02 opens warm mode (FB-R4); checks, chunks, studio and app steps are `fresh`.
    const contextMode = contextModeFor(step, caps, { chunk: chunk !== undefined, warm: warmOn() });
    const inSession = contextMode === 'session';
    const schemaText = `Return only a JSON object that matches this JSON Schema:\n${JSON.stringify(schema, null, 2)}`;
    let system: string = step.instructions;
    if (caps.structuredOutput !== 'native-schema') system += `\n\n${schemaText}`;
    const inputHash = hashInput(input);
    const skills = deps.skills?.(project, req.skillsTargetId ?? req.nodeId, step.id) ?? [];
    const skillsRecord = skillsJson(skills);
    // FB1-T02 (spec 18 §2): a `film` step runs with the film brain when the brain names this backend.
    const brain = step.scope === 'film' ? readBrain(project.db.sqlite) : undefined;
    const fromBrain = brain !== undefined && brain.backend === backend.id ? brain : undefined;
    const effort = fromBrain === undefined
      ? (caps.effortLevels?.includes(step.effort) ? step.effort : undefined)
      : [step.effort, fromBrain.effort].find((e) => caps.effortLevels?.includes(e));
    const base = {
      stepId: step.id,
      system,
      attachments: context.attachments ?? [],
      outputSchema: schema,
      workingDir: project.root,
      timeoutMs: step.timeoutMs,
      maxTurns: step.maxTurns,
      ...(skills.length > 0 && !inSession ? { skills: skills.map(({ name, body }) => ({ name, body })) } : {}),
      ...(effort !== undefined ? { effort } : {}),
      ...(fromBrain !== undefined ? { model: fromBrain.model, fromFilm: true } : {}),
    } satisfies Omit<LlmRequest, 'runId' | 'sessionId' | 'user'>;

    const live = (): boolean => !flight.closed;

    let attempt = 1;
    let user = context.user;
    let continueWith: { session: string; message: string } | undefined;
    let sessionId = newSessionId();
    // A-FB2-T04a-1: in session mode the system text is only the pack; instructions, schema, skills and lessons ride in the step message.
    let turn: PreparedTurn | undefined;
    let resumeNow = false;
    let pack: ReturnType<typeof buildPack> | undefined;
    let sessionSummary = '';
    const stepMessage = (): string =>
      [
        `# Step: ${step.id}`,
        step.instructions,
        caps.structuredOutput !== 'native-schema' ? schemaText : null,
        skills.length > 0 ? skills.map((k) => `## Skill: ${k.name}\n\n${k.body.trim()}`).join('\n\n') : null,
        applied.length > 0 ? `${LESSONS_HEADING}\n\n${applied.map((l) => `- ${l.text}`).join('\n')}` : null,
        built.user,
      ]
        .filter((p): p is string => p !== null && p !== '')
        .join('\n\n');
    const startTurn = (): void => {
      pack ??= buildPack(project);
      turn = sessions.prepareTurn(project, {
        backend,
        model: fromBrain?.model ?? null,
        effort: effort ?? null,
        pack,
        workingDir: project.root,
        tokenCap: deps.tokenCap?.() ?? BRAIN_TOKEN_CAP,
      });
      resumeNow = turn.resume;
      sessionSummary = turn.summary;
      sessionId = turn.native;
      system = pack.text;
      user = turn.resume || sessionSummary === '' ? stepMessage() : `${sessionSummary}\n\n${stepMessage()}`;
    };
    const journaled = step.scope === 'film' && chunk === undefined;
    if (inSession) startTurn();
    // FB3-T03 (spec 18 §5): the film's first turn on a `replay` backend after a provider switch records `brain.switch` and carries a bounded transcript.
    if (journaled && contextMode === 'replay' && caps.contextMode === 'replay') {
      const from = switchedFrom(project, backend.id);
      if (from !== undefined) {
        const at = deps.clock.now();
        project.tx((tx) => appendTurn(tx, project, { sessionId: null, runId: null, step: 'brain.switch', role: 'user', content: { from, to: backend.id }, now: at }));
        const transcript = buildTranscript(project, { budgetBytes: transcriptBudget(caps.maxInputTokens, system, user) });
        if (transcript !== '') user = `${preamble}\n\n${transcript}\n\n${built.user}`.replace(/^\n+/, '');
      }
    }
    // The step's own text for the journal: never the preamble.
    let turnMessage = built.user;

    for (;;) {
      if (flight.controller.signal.aborted) return abortedResult();
      const runId = newRunId();
      chunk?.runs.add(runId);
      const startedAt = deps.clock.now();
      const prompt = continueWith?.message ?? user;
      const log = new RunLog(project.root, runId);
      log.writeInputs(system, prompt);
      write(ctx, (tx, emit) => {
        tx.sqlite
          .prepare('INSERT INTO llm_run (id, node_id, step, backend, status, input_hash, skills_json, lessons_json, session_id, started_at, attempt, context_mode) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(runId, req.nodeId, step.id, backend.id, 'running', inputHash, skillsRecord, lessonsRecord, continueWith?.session ?? sessionId, startedAt, attempt, contextMode);
        if (attempt === 1) for (const l of applied) tx.sqlite.prepare('UPDATE lesson SET applied_count = applied_count + 1, last_applied_at = ? WHERE id = ?').run(startedAt, l.id);
        emit([{ type: 'llm.run.updated', entityId: runId, data: { node_id: req.nodeId, step: step.id, backend: backend.id, status: 'running', error: null, started_at: startedAt, finished_at: null } }]);
      });

      if (chunk !== undefined && live()) project.events.emitVolatile('llm.progress', runId, { runId, phase: `chunk ${chunk.index + 1}/${chunk.total}` });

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
        ...(deps.onUsageLimits !== undefined ? { onUsageLimits: deps.onUsageLimits } : {}),
        onProgress: (p: LlmProgress) => {
          if (p.kind === 'stderr' && typeof p.text === 'string') log.stderr(p.text);
          else if (p.kind === 'event') {
            if (p.event !== undefined) log.event(p.event);
            if (chunk === undefined && typeof p.phase === 'string' && caps.streaming && live()) project.events.emitVolatile('llm.progress', runId, { runId, phase: p.phase });
          }
        },
      };

      let result: LlmResult | undefined;
      let failure: KineError | undefined;
      try {
        result =
          continueWith !== undefined && backend.continue !== undefined
            ? await backend.continue(continueWith.session, continueWith.message, runCtx)
            : await backend.run({ ...base, system, runId, sessionId, user: prompt, ...(inSession && resumeNow ? { resume: sessionId } : {}) }, runCtx);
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
              'UPDATE llm_run SET status = ?, backend_version = ?, model = ?, session_id = COALESCE(?, session_id), result_rel_path = ?, error_json = ?, cost_estimate_usd = ?, finished_at = ?, input_tokens = ?, output_tokens = ?, cache_read_tokens = ?, cache_write_tokens = ? WHERE id = ?',
            )
            .run(
              status,
              fields.result?.backendVersion ?? null,
              fields.result?.model ?? base.model ?? null,
              fields.result?.session ?? null,
              fields.relPath ?? null,
              fields.error === undefined ? null : JSON.stringify(fields.error),
              fields.result?.costEstimateUsd ?? null,
              finishedAt,
              fields.result?.tokens?.input ?? null,
              fields.result?.tokens?.output ?? null,
              fields.result?.tokens?.cacheRead ?? null,
              fields.result?.tokens?.cacheWrite ?? null,
              runId,
            );
          if (journaled) {
            const at = { sessionId: turn?.id ?? null, runId, step: step.id, now: finishedAt };
            appendTurn(tx, project, { ...at, role: 'user', content: { step: step.id, message: turnMessage } });
            appendTurn(tx, project, {
              ...at,
              role: 'assistant',
              content: fields.result !== undefined ? { output: fields.result.output, ...(fields.result.cacheLifetimeMs !== undefined ? { cacheLifetimeMs: fields.result.cacheLifetimeMs } : {}) } : { error: fields.error },
              tokens: fields.result?.tokens,
            });
          }
          emit([{ type: 'llm.run.updated', entityId: runId, data: { status, error: fields.error ?? null, finished_at: finishedAt } }]);
        });
      };

      if (failure !== undefined || result === undefined) {
        // An abort/timeout explains only a generic rejection; a specific backend error keeps its own meaning.
        const generic = failure === undefined || GENERIC_CODES.has(failure.code);
        const cause = !generic ? 'error' : timedOut ? 'timeout' : flight.controller.signal.aborted ? 'abort' : 'error';
        const t = classify(failure ?? kineError('internal', 'no result').kine, cause, finishedAt);
        // The node reason is deliberately generic; keep the real error visible for diagnosis.
        console.error(`[kine] llm run ${runId} ended ${t.run} (${cause}): ${JSON.stringify(failure ?? 'no result')}`);
        if (failure !== undefined && cause === 'error') deps.onBackendError?.(failure);
        closeRow(t.run, { error: t.error });
        if (inSession && turn !== undefined && live()) {
          const sid = turn.id;
          // A rejected resume starts one new session for the same step; it is not an attempt (spec 18 §4.4).
          const missing = resumeNow && failure?.providerCode === 'session_missing' && !flight.controller.signal.aborted;
          const why = missing ? 'session not found' : cause === 'abort' ? 'stopped' : cause === 'timeout' ? 'timed out' : 'failed';
          write(ctx, (tx) => sessions.markStale(tx, project, sid, why));
          if (missing) {
            continueWith = undefined;
            startTurn();
            continue;
          }
        }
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
        if (chunk !== undefined) {
          // Chunk of a `runChunks`: only the run row; the node and `onSuccess` belong to the merged commit.
          closeRow('succeeded', { result, ...(relPath !== undefined ? { relPath } : {}) });
        } else if (live()) {
          project.tx((tx) => {
            closeRow('succeeded', { result, ...(relPath !== undefined ? { relPath } : {}) });
            if (turn !== undefined) sessions.recordTurn(tx, project, turn.id, { tokens: result.tokens, backendVersion: result.backendVersion });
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
      turnMessage = `${built.user}\n\n${message}`;
      if (inSession) {
        // Same film session (08 §5): continue it, or resume it with the issues appended.
        if (backend.continue !== undefined) continueWith = { session: result.session ?? sessionId, message };
        else {
          continueWith = undefined;
          user = `${user}\n\n${message}`;
          resumeNow = true;
        }
      } else if (caps.sessions && backend.continue !== undefined && result.session !== undefined) {
        continueWith = { session: result.session, message };
      } else {
        continueWith = undefined;
        user = `${context.user}\n\n${message}`;
        sessionId = newSessionId();
      }
    }
  }

  /** Output of an earlier succeeded run of this node and step with the same input hash (Retry resumes, Q-1-114). */
  function reusableOutput<O>(project: OpenProject, nodeId: string, step: AnyStep, inputHash: string): O | undefined {
    const rows = project.db.sqlite
      .prepare("SELECT result_rel_path AS rel FROM llm_run WHERE node_id = ? AND step = ? AND input_hash = ? AND status = 'succeeded' AND result_rel_path IS NOT NULL ORDER BY started_at DESC, id DESC")
      .all(nodeId, step.id, inputHash) as { rel: string }[];
    for (const { rel } of rows) {
      try {
        const parsed = step.output.safeParse(JSON.parse(readFileSync(join(project.root, rel), 'utf8')));
        if (parsed.success) return parsed.data as O;
      } catch {
        // missing or unreadable log: run the chunk again
      }
    }
    return undefined;
  }

  async function runChunks<I, O>(ctx: RunStepCtx, req: RunChunksRequest<I, O>): Promise<StepRunResult<O>> {
    const step: AnyStep = deps.steps.get(req.stepId);
    if (req.inputs.length === 0) throw kineError('invalid_request', 'runChunks needs at least one input', { scope: 'llm', at: deps.clock.now() });
    const inputs: unknown[] = req.inputs.map((raw) => {
      const parsed = step.input.safeParse(raw);
      if (!parsed.success) throw kineError('invalid_request', `invalid input for step ${step.id}: ${issuesOf(parsed.error).join('; ')}`, { scope: 'llm', at: deps.clock.now() });
      return parsed.data as unknown;
    });
    const began = await beginWork(ctx, step, req.nodeId);
    if ('early' in began) return began.early as StepRunResult<O>;
    const { project } = ctx;
    const { backend, caps, flight, begin, release: endFlight } = began.work;
    // Only a resume (Retry / unpause) may reuse finished chunks; a fresh start or a regenerate runs every chunk.
    const resuming = begin === 'retry' || begin === 'resumed';

    const total = inputs.length;
    const outputs: (O | undefined)[] = new Array<O | undefined>(total).fill(undefined);
    let first: { index: number; terminal: Terminal } | undefined;
    const fail = (index: number, terminal: Terminal): void => {
      if (first !== undefined) return;
      first = { index, terminal };
      flight.controller.abort(); // the other chunks stop; their outcomes are ignored
    };

    try {
      await Promise.all(
        inputs.map(async (input, index) => {
          const hit = resuming ? reusableOutput<O>(project, req.nodeId, step, hashInput(input)) : undefined;
          if (hit !== undefined) {
            outputs[index] = hit;
            return;
          }
          let release: () => void;
          try {
            release = await limiter.acquire(flight.controller.signal);
          } catch {
            fail(index, classify(kineError('internal', 'aborted').kine, 'abort', deps.clock.now()));
            return;
          }
          const mine = new Set<string>();
          try {
            if (first !== undefined) return; // another chunk failed while this one queued
            let own: Terminal | undefined;
            const r = await execute<O>(ctx, { stepId: req.stepId, nodeId: req.nodeId, ...(req.skillsTargetId !== undefined ? { skillsTargetId: req.skillsTargetId } : {}), input }, step, input, backend, caps, flight, (t) => void (own = t), { index, total, runs: mine });
            if (r.ok) outputs[index] = r.output;
            else fail(index, own ?? classify(r.error, 'error', deps.clock.now()));
          } catch (e) {
            const error: KineError = { code: 'internal', message: e instanceof Error ? e.message : String(e), retryable: false, scope: 'llm', at: deps.clock.now() };
            fail(index, { run: 'failed', node: 'failed', outcome: 'failed', error, reason: { code: error.code, message: error.message, retryable: false } });
            failOpenRuns(ctx, flight, req.nodeId, error, mine);
          } finally {
            release();
          }
        }),
      );

      const finish = (t: Terminal): void => {
        if (flight.closed) return;
        try {
          setNode(ctx, req.nodeId, t.node, t.reason);
        } catch {
          // the project went away under us; the next open reconciles
        }
      };
      if (first !== undefined) {
        const { index, terminal } = first as { index: number; terminal: Terminal };
        // An abort (cancel, close) keeps its plain reason; a real failure names the chunk.
        if (terminal.run === 'cancelled') {
          finish(terminal);
          return { ok: false, outcome: terminal.outcome, error: terminal.error };
        }
        const message = `Chunk ${index + 1}/${total}: ${terminal.error.message}`;
        const error: KineError = { ...terminal.error, message };
        finish({ ...terminal, error, reason: { ...terminal.reason, message } });
        return { ok: false, outcome: terminal.outcome, error };
      }
      if (flight.closed) return { ok: false, outcome: 'interrupted', error: kineError('internal', 'Interrupted: cancelled', { scope: 'llm', at: deps.clock.now() }).kine };

      // Every chunk succeeded: one transaction for the merged persistence and `ready` (Q-1-111).
      try {
        const merged = req.merge(outputs as O[]);
        project.tx((tx) => {
          step.onSuccess?.(tx, merged, { project, now: deps.clock.now(), input: inputs });
          setNode(ctx, req.nodeId, 'done', null);
        });
        return { ok: true, output: merged, attempts: 1 };
      } catch (e) {
        const error: KineError = { code: 'internal', message: e instanceof Error ? e.message : String(e), retryable: false, scope: 'llm', at: deps.clock.now() };
        finish({ run: 'failed', node: 'failed', outcome: 'failed', error, reason: { code: error.code, message: error.message, retryable: false } });
        return { ok: false, outcome: 'failed', error };
      }
    } finally {
      endFlight();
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
    runChunks,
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
