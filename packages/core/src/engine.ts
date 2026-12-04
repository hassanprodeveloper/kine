// Headless engine (01 §1, DL-12): loads `*.module.ts`, starts them in dependsOn order and routes
// envelopes from the host transport to the command/query registries and the stream registry.
import {
  type Envelope,
  EnvelopeSchema,
  ERROR_CODES,
  type ErrorCode,
  type KineError,
  KineErrorSchema,
  LOCAL_DESKTOP_CLIENT_ID,
  type Stream,
} from '@kine/schema';
import * as z from 'zod';
import type { CommandDef, HandlerCtx } from './commands/define';
import type { CommandJournal } from './events/command-journal';
import { KineErrorException } from './errors';
import { discoverCommands } from './commands/registry';
import type { HostPorts, Paths } from './host/ports';
import type { EngineContext, EngineModule, EngineServices } from './modules';
// Type-only: pulls in the `diagnostics` EngineServices declaration merge.
import type {} from './diagnostics/diagnostics.module';
import type { QueryDef } from './queries/define';
import { discoverQueries } from './queries/registry';
import { createStreamRegistry, type StreamSink } from './streams';

/** 03 §1: payload size cap per message. */
export const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;

const LOCAL_CLIENT_PERMISSIONS = ['*'];

export interface EngineOptions {
  paths: Paths;
  host: HostPorts;
  boot: EngineContext['boot'];
  /** Test override: replaces `*.module.ts` discovery. */
  modules?: EngineModule[];
  /** Test override: replaces command/query discovery. */
  defs?: { commands: CommandDef[]; queries: QueryDef[] };
  /** Called with where/what when a command-journal operation fails (never rethrown). */
  onDiagnostic?: (where: string, err: unknown) => void;
}

export interface EngineDiagnostics {
  /** Command-journal read/write/parse failures swallowed so the command result is still delivered. */
  journalErrors: number;
}

export interface Engine {
  readonly diagnostics: EngineDiagnostics;
  stop(): Promise<void>;
}

const OutcomeSchema = z.union([
  z.object({ ok: z.literal(true), data: z.unknown() }),
  z.object({ ok: z.literal(false), error: KineErrorSchema }),
]);

type ModuleFile = Record<string, unknown>;

function isModule(v: unknown): v is EngineModule {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as EngineModule).id === 'string' &&
    typeof (v as EngineModule).init === 'function'
  );
}

export function discoverModules(): EngineModule[] {
  const files = import.meta.glob<ModuleFile>(['./**/*.module.ts', '!./**/*.test.ts'], { eager: true });
  // A module is often exported both by name and as default: dedupe by identity.
  const out = new Set<EngineModule>();
  for (const mod of Object.values(files)) {
    for (const exported of Object.values(mod)) if (isModule(exported)) out.add(exported);
  }
  return [...out];
}

/** Topological order by `dependsOn`; ties keep input order sorted by id for determinism. */
export function orderModules(mods: EngineModule[]): EngineModule[] {
  const byId = new Map<string, EngineModule>();
  for (const m of mods) {
    if (byId.has(m.id)) throw new Error(`duplicate engine module id "${m.id}"`);
    byId.set(m.id, m);
  }
  const out: EngineModule[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (m: EngineModule, trail: string[]): void => {
    const s = state.get(m.id);
    if (s === 'done') return;
    if (s === 'visiting') throw new Error(`engine module dependency cycle: ${[...trail, m.id].join(' -> ')}`);
    state.set(m.id, 'visiting');
    for (const dep of m.dependsOn ?? []) {
      const d = byId.get(dep);
      if (d === undefined) throw new Error(`engine module "${m.id}" depends on missing module "${dep}"`);
      visit(d, [...trail, m.id]);
    }
    state.set(m.id, 'done');
    out.push(m);
  };
  for (const m of [...mods].sort((a, b) => a.id.localeCompare(b.id))) visit(m, []);
  return out;
}

/** Walks a structured-clone value and sums an approximate byte size; stops early past `limit`. */
export function exceedsBytes(value: unknown, limit: number): boolean {
  let total = 0;
  const stack: unknown[] = [value];
  const seen = new Set<object>();
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v === 'string') total += Buffer.byteLength(v);
    else if (typeof v === 'number') total += 8;
    else if (typeof v === 'boolean') total += 1;
    else if (typeof v === 'object' && v !== null) {
      if (seen.has(v)) continue;
      seen.add(v);
      if (ArrayBuffer.isView(v)) total += v.byteLength;
      else if (v instanceof ArrayBuffer) total += v.byteLength;
      else if (Array.isArray(v)) {
        for (let i = 0; i < v.length; i++) stack.push(v[i]);
      }
      else
        for (const [k, x] of Object.entries(v)) {
          total += Buffer.byteLength(k);
          stack.push(x);
        }
    }
    if (total > limit) return true;
  }
  return false;
}

function isErrorCode(c: unknown): c is ErrorCode {
  return typeof c === 'string' && (ERROR_CODES as readonly string[]).includes(c);
}

function toKineError(e: unknown, at: number): KineError {
  if (e instanceof KineErrorException) {
    const parsed = KineErrorSchema.safeParse(e.kine);
    if (parsed.success) return parsed.data;
  }
  if (typeof e === 'object' && e !== null) {
    const o = e as { code?: unknown; message?: unknown; retryable?: unknown };
    if (isErrorCode(o.code) && typeof o.message === 'string') {
      return { code: o.code, message: o.message, retryable: o.retryable === true, at };
    }
  }
  return { code: 'internal', message: 'internal error', retryable: false, at };
}

const idOf = (raw: unknown): string | null => {
  if (typeof raw !== 'object' || raw === null) return null;
  const id = (raw as { id?: unknown }).id;
  return typeof id === 'string' && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id) ? id : null;
};

export async function createEngine(opts: EngineOptions): Promise<Engine> {
  const { paths, host, boot } = opts;
  const transport = host.transport;
  if (transport === undefined) throw new Error('engine requires host.transport');

  const services = new Map<keyof EngineServices, unknown>();
  const ctx: EngineContext = {
    paths,
    host,
    boot,
    now: () => host.clock.now(),
    get: (k) => {
      if (!services.has(k)) throw new Error(`engine service "${String(k)}" is not provided`);
      return services.get(k) as never;
    },
    provide: (k, v) => {
      if (services.has(k)) throw new Error(`engine service "${String(k)}" already provided`);
      services.set(k, v);
    },
    has: (k) => services.has(k),
  };
  const streams = createStreamRegistry();
  ctx.provide('streams', streams);

  const commands = new Map<string, CommandDef>();
  const queries = new Map<string, QueryDef>();
  if (opts.defs !== undefined) {
    for (const c of opts.defs.commands) commands.set(c.type, c);
    for (const q of opts.defs.queries) queries.set(q.type, q);
  } else {
    for (const [k, v] of discoverCommands()) commands.set(k, v);
    for (const [k, v] of discoverQueries()) queries.set(k, v);
  }

  const modules = orderModules(opts.modules ?? discoverModules());
  for (const m of modules) await m.init(ctx);
  for (const m of modules) await m.start?.(ctx);

  const post = (m: Envelope | { kind: 'result'; id: string; ok: boolean; data?: unknown; error?: KineError }): void => {
    transport.post(m);
  };
  const fail = (id: string, code: ErrorCode, message: string): void =>
    post({ kind: 'result', id, ok: false, error: { code, message, retryable: false, at: ctx.now() } });

  // key = stream, value = unsubscribe
  const subscriptions = new Map<Stream, () => void>();
  const dropSubscriptions = (): void => {
    for (const off of subscriptions.values()) off();
    subscriptions.clear();
  };

  // Subscribe/unsubscribe share one queue (03 §5: snapshot + subscribe race); queries do not wait on it.
  let queue: Promise<void> = Promise.resolve();
  const enqueue = (id: string, job: () => void): void => {
    queue = queue.then(() => {
      try {
        job();
      } catch {
        fail(id, 'internal', 'internal error');
      }
    });
  };

  type Outcome = { ok: true; data: unknown } | { ok: false; error: KineError };
  const failure = (code: ErrorCode, message: string): Outcome => ({
    ok: false,
    error: { code, message, retryable: false, at: ctx.now() },
  });
  const inflight = new Map<string, Promise<Outcome>>();
  const diagnostics: EngineDiagnostics = { journalErrors: 0 };
  const diagnose = (where: string, err: unknown, countAsJournal = true): void => {
    if (countAsJournal) diagnostics.journalErrors++;
    try {
      if (ctx.has('diagnostics')) {
        const stack = !countAsJournal && err instanceof Error && err.stack !== undefined ? { stack: err.stack } : {};
        ctx.get('diagnostics').log('error', { where, err: err instanceof Error ? err.message : String(err), ...stack });
      }
    } catch {
      // logging never breaks command handling
    }
    try {
      opts.onDiagnostic?.(where, err);
    } catch {
      // a diagnostics hook must never break command handling
    }
  };

  async function runDef(
    def: CommandDef | QueryDef,
    env: Extract<Envelope, { kind: 'command' | 'query' }>,
  ): Promise<void> {
    const wantsProject = def.stream === 'project';
    const isProject = env.stream !== 'app';
    if (wantsProject !== isProject) {
      fail(env.id, 'invalid_request', `${env.type} expects a ${def.stream} stream`);
      return;
    }
    const journal =
      env.kind === 'command' && ctx.has('commandJournals')
        ? ctx
            .get('commandJournals')
            .for(isProject ? 'project' : 'app', isProject ? env.stream.slice('project:'.length) : undefined)
        : undefined;
    const postOutcome = (o: Outcome): void =>
      post(
        o.ok
          ? { kind: 'result', id: env.id, ok: true, data: o.data }
          : { kind: 'result', id: env.id, ok: false, error: o.error },
      );
    // 03 §1 commandId replay: stored result first, then an in-flight duplicate, else run once.
    if (journal !== undefined) {
      let stored: ReturnType<CommandJournal['get']>;
      try {
        stored = journal.get(env.id);
      } catch (e) {
        diagnose('journal.get', e);
        fail(env.id, 'internal', 'internal error');
        return;
      }
      // Replay only a row of the same command type and client; an invalid row is ignored (runs the handler).
      if (stored !== null && stored.type === env.type && stored.clientId === env.clientId) {
        const parsed = OutcomeSchema.safeParse(stored.result);
        if (parsed.success) {
          postOutcome(parsed.data as Outcome);
          return;
        }
        diagnose('journal.result', parsed.error);
      }
      const running = inflight.get(env.id);
      if (running !== undefined) {
        postOutcome(await running);
        return;
      }
    }
    const run = (async (): Promise<Outcome> => {
      const payload = def.payload.safeParse(env.payload);
      if (!payload.success) return failure('invalid_request', `invalid payload for ${env.type}`);
      const hctx: HandlerCtx = {
        client: { id: env.clientId, permissions: LOCAL_CLIENT_PERMISSIONS },
        ...(env.kind === 'command' ? { commandId: env.id } : {}),
        now: ctx.now(),
        engine: ctx,
        ...(isProject ? { projectId: env.stream.slice('project:'.length) } : {}),
      };
      try {
        const out = await def.handle(hctx, payload.data);
        const result = def.result.safeParse(out);
        if (!result.success) return failure('internal', `invalid result from ${env.type}`);
        return { ok: true, data: result.data };
      } catch (e) {
        const error = toKineError(e, ctx.now());
        // The client only sees "internal error"; the real cause goes to the (redacted) diagnostics log.
        if (error.code === 'internal' && !(e instanceof KineErrorException)) diagnose(`handler:${env.type}`, e, false);
        return { ok: false, error };
      }
    })();
    if (journal === undefined) {
      postOutcome(await run);
      return;
    }
    inflight.set(env.id, run);
    try {
      const outcome = await run;
      try {
        journal.put({
          commandId: env.id,
          clientId: env.clientId,
          type: env.type,
          receivedAt: ctx.now(),
          result: outcome,
        });
      } catch (e) {
        // A failed journal write must not fail the command; a retry may re-run it (Q-1-79).
        diagnose('journal.put', e);
      }
      postOutcome(outcome);
    } finally {
      inflight.delete(env.id);
    }
  }

  const handle = (raw: unknown, id: string | null): void => {
    if (exceedsBytes(raw, MAX_MESSAGE_BYTES)) {
      if (id !== null) fail(id, 'invalid_request', 'message exceeds the 4 MB limit');
      return;
    }
    const parsed = EnvelopeSchema.safeParse(raw);
    if (!parsed.success) {
      if (id !== null) fail(id, 'invalid_request', 'invalid envelope');
      return;
    }
    const env = parsed.data;
    switch (env.kind) {
      case 'command': {
        const def = commands.get(env.type);
        if (def === undefined) fail(env.id, 'invalid_request', `unknown command ${env.type}`);
        else void runDef(def, env).catch(() => fail(env.id, 'internal', 'internal error'));
        return;
      }
      case 'query': {
        const def = queries.get(env.type);
        if (def === undefined) fail(env.id, 'invalid_request', `unknown query ${env.type}`);
        else void runDef(def, env).catch(() => fail(env.id, 'internal', 'internal error'));
        return;
      }
      case 'subscribe':
        enqueue(env.id, () => {
          const journal = streams.journalFor(env.stream);
          if (journal === undefined) {
            fail(env.id, 'invalid_request', `no such stream ${env.stream}`);
            return;
          }
          subscriptions.get(env.stream)?.();
          subscriptions.delete(env.stream);
          const sink: StreamSink = {
            // Subscribe envelopes carry no client id (03 §1), so this is the V1 local client.
            clientId: LOCAL_DESKTOP_CLIENT_ID,
            frame: (f) => post({ kind: 'frame', stream: f.stream, fromSeq: f.fromSeq, toSeq: f.toSeq, events: f.events }),
            reset: (reason) => post({ kind: 'stream.reset', stream: env.stream, reason }),
          };
          subscriptions.set(env.stream, journal.subscribe(env.afterSeq, sink));
          post({ kind: 'result', id: env.id, ok: true, data: null });
        });
        return;
      case 'unsubscribe':
        enqueue(env.id, () => {
          subscriptions.get(env.stream)?.();
          subscriptions.delete(env.stream);
          post({ kind: 'result', id: env.id, ok: true, data: null });
        });
        return;
      default:
        // result / frame / stream.reset are engine → client only; they carry no request id to answer.
        return;
    }
  };

  const off = transport.onMessage((raw) => {
    const id = idOf(raw);
    try {
      handle(raw, id);
    } catch {
      // A bad message must never take the engine down.
      if (id !== null) fail(id, 'internal', 'internal error');
    }
  });
  const offReset = transport.onReset(dropSubscriptions);

  return {
    diagnostics,
    async stop() {
      off();
      offReset();
      dropSubscriptions();
      await queue;
      for (const m of [...modules].reverse()) await m.stop?.(ctx);
    },
  };
}
