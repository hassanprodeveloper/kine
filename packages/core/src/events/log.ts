// EventLog: validated, persisted-then-published events for one stream (03 §2, Q-1-40).
//   emit()          appends inside the caller's transaction and stages the events;
//   transaction()   the only commit path: runs the caller's tx runner, publishes staged events to
//                   listeners and the hub after it commits, drops them when it throws;
//   emit()          only valid inside transaction(): appends in the caller's tx and stages.
import { eventSchemas, isVolatileEventType, type Event, type EventMap } from '@kine/schema';
import { kineError } from '../errors';
import type { Clock } from '../host/ports';
import type { EventStore } from './store';

export interface EmitInput<K extends keyof EventMap = keyof EventMap> {
  type: K;
  entityId: string;
  data: EventMap[K];
}

export interface EmitContext {
  /** Command that caused these events (stored as `command_id`, surfaced as `causedBy`). */
  commandId?: string;
  /** Caller's client: its subscriptions get these events flushed immediately (03 §2 Batching). */
  clientId?: string;
}

export type CommittedTap = (events: Event[], ctx: EmitContext) => void;
export type EventHandler<K extends keyof EventMap = keyof EventMap> = (
  event: Event & { type: K; data: EventMap[K] },
) => void;

export interface EventLogOptions {
  clock: Clock;
  /** Called when a listener or tap throws; the error never reaches the emitter. */
  onListenerError?: (err: unknown, event: Event) => void;
}

interface Staged {
  events: Event[];
  ctx: EmitContext;
}

export class EventLog {
  private staged: Staged[] = [];
  private depth = 0;
  private readonly handlers = new Map<string, Set<EventHandler>>();
  private readonly taps = new Set<CommittedTap>();

  constructor(
    readonly store: EventStore,
    private readonly opts: EventLogOptions,
  ) {}

  /** Validates against the registered schema, appends (inside the caller's tx) and stages. */
  emit(inputs: EmitInput[], ctx: EmitContext = {}): Event[] {
    if (this.depth === 0) throw this.fail('emit outside a transaction: wrap it in EventLog.transaction()');
    if (inputs.length === 0) return [];
    for (const i of inputs) {
      if (isVolatileEventType(i.type)) throw this.fail(`${i.type} is volatile: use emitVolatile`);
      this.validate(i.type, i.data);
    }
    const ts = this.opts.clock.now();
    const seqs = this.store.append(
      inputs.map((i) => ({
        ts,
        type: i.type,
        entityId: i.entityId,
        data: i.data,
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
      })),
    );
    const events = inputs.map((i, n): Event => {
      const e: Event = { seq: seqs[n]!, ts, type: i.type, entityId: i.entityId, data: i.data };
      if (ctx.commandId !== undefined) e.causedBy = ctx.commandId;
      return e;
    });
    this.staged.push({ events, ctx });
    return events;
  }

  /** Volatile progress tick: `seq: 0`, never stored, published immediately (no transaction). */
  emitVolatile<K extends 'download.progress' | 'llm.progress' | 'export.progress'>(
    type: K,
    entityId: string,
    data: EventMap[K],
  ): void {
    this.validate(type, data);
    this.publish([{ seq: 0, ts: this.opts.clock.now(), type, entityId, data }], {});
  }

  /**
   * `run` is the caller's transaction runner (e.g. `(fn) => db.transaction(fn)()`). Staged events
   * are published after it returns, or dropped when it throws. Nested calls publish at the outermost.
   */
  transaction<T>(run: (body: () => T) => T, body: () => T): T {
    const outer = this.depth === 0;
    const mark = this.staged.length;
    this.depth++;
    let result: T;
    try {
      result = run(body);
    } catch (e) {
      this.depth--;
      this.staged.length = outer ? 0 : mark;
      throw e;
    }
    this.depth--;
    if (outer) {
      const batches = this.staged;
      this.staged = [];
      for (const b of batches) this.publish(b.events, b.ctx);
    }
    return result;
  }

  /** Listener fired after the emitting transaction commits (Q-1-40). Returns an unsubscribe. */
  on<K extends keyof EventMap>(type: K, handler: EventHandler<K>): () => void {
    let set = this.handlers.get(type);
    if (!set) this.handlers.set(type, (set = new Set()));
    set.add(handler as EventHandler);
    return () => set.delete(handler as EventHandler);
  }

  /** Used by StreamHub: receives every published batch (persisted and volatile). */
  tap(fn: CommittedTap): () => void {
    this.taps.add(fn);
    return () => this.taps.delete(fn);
  }

  private publish(events: Event[], ctx: EmitContext): void {
    for (const tap of this.taps) {
      try {
        tap(events, ctx);
      } catch (err) {
        this.opts.onListenerError?.(err, events[0]!);
      }
    }
    for (const e of events) {
      for (const h of this.handlers.get(e.type) ?? []) {
        try {
          h(e as never);
        } catch (err) {
          this.opts.onListenerError?.(err, e);
        }
      }
    }
  }

  private fail(message: string): Error {
    return kineError('internal', message, { at: this.opts.clock.now() });
  }

  private validate(type: string, data: unknown): void {
    const schema = eventSchemas[type];
    if (!schema) throw this.fail(`unknown event type: ${type}`);
    const r = schema.safeParse(data);
    if (!r.success) throw this.fail(`invalid ${type} event data: ${r.error.message}`);
  }
}
