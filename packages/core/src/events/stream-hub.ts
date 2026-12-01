// StreamHub: resumable subscriptions (03 §5) with frame batching (03 §2).
//   subscribe(stream, afterSeq, sink): replay persisted events after `afterSeq`, then live.
//   `afterSeq` older than the oldest retained row -> `stream.reset` (compacted).
//   Live events are batched into frames flushed at most every 250 ms, except for the
//   caller's own command-caused events, which flush immediately to that caller's sinks.
import type { Envelope, Event, Stream } from '@kine/schema';
import { kineError } from '../errors';
import type { Timers } from '../host/ports';
import type { EmitContext, EventLog } from './log';

type FrameEnvelope = Extract<Envelope, { kind: 'frame' }>;
type StreamResetEnvelope = Extract<Envelope, { kind: 'stream.reset' }>;

export const FRAME_FLUSH_MS = 250;
export const REPLAY_BATCH = 500;

/**
 * H9: within one frame, repeated `studio.updated` for the same submission merge into one event at the last one's
 * position (later fields win), so a card re-renders once per frame. Other events pass through untouched.
 */
export function coalesceStudio(events: Event[]): Event[] {
  const last = new Map<string, number>();
  events.forEach((e, i) => {
    if (e.type === 'studio.updated') last.set(e.entityId, i);
  });
  if (last.size === 0) return events;
  const merged = new Map<string, Record<string, unknown>>();
  const out: Event[] = [];
  events.forEach((e, i) => {
    if (e.type !== 'studio.updated') return void out.push(e);
    merged.set(e.entityId, { ...merged.get(e.entityId), ...(e.data as Record<string, unknown>) });
    if (last.get(e.entityId) === i) out.push({ ...e, data: merged.get(e.entityId) });
  });
  return out;
}

export interface HubSink {
  /** Identifies the client so its own command-caused events flush immediately. */
  clientId?: string;
  send(msg: FrameEnvelope | StreamResetEnvelope): void;
}

export interface StreamHubOptions {
  timers: Timers;
  flushMs?: number;
  replayBatch?: number;
  /** Called when a sink throws while receiving a replay or live frame; that subscription is dropped. */
  onSinkError?: (err: unknown, stream: Stream) => void;
}

interface Sub {
  sink: HubSink;
  pending: Event[];
  delivered: number;
  timer: unknown;
  closed: boolean;
}

interface Registered {
  log: EventLog;
  subs: Set<Sub>;
}

export class StreamHub {
  private readonly streams = new Map<Stream, Registered>();
  private readonly flushMs: number;
  private readonly replayBatch: number;

  constructor(private readonly opts: StreamHubOptions) {
    this.flushMs = opts.flushMs ?? FRAME_FLUSH_MS;
    this.replayBatch = opts.replayBatch ?? REPLAY_BATCH;
  }

  /** Registers a stream's log; returns a function that detaches it (closing its subscriptions). */
  addStream(stream: Stream, log: EventLog): () => void {
    if (this.streams.has(stream)) throw kineError('internal', `stream already registered: ${stream}`);
    const reg: Registered = { log, subs: new Set() };
    this.streams.set(stream, reg);
    const untap = log.tap((events, ctx) => this.publish(stream, reg, events, ctx));
    return () => {
      untap();
      for (const s of reg.subs) this.close(s);
      reg.subs.clear();
      this.streams.delete(stream);
    };
  }

  /**
   * `afterSeq === null`: live only, no replay. Returns an unsubscribe. When a reset is sent
   * nothing is registered: the client re-queries the snapshot and subscribes again.
   */
  subscribe(stream: Stream, afterSeq: number | null, sink: HubSink): () => void {
    const reg = this.streams.get(stream);
    if (!reg) throw kineError('internal', `unknown stream: ${stream}`);
    const store = reg.log.store;
    const last = store.lastSeq();

    if (afterSeq !== null) {
      const oldest = store.minSeq() ?? last + 1;
      if (afterSeq < oldest - 1) {
        sink.send({ kind: 'stream.reset', stream, reason: 'compacted' });
        return () => {};
      }
      if (afterSeq > last) {
        // Client is ahead of this store (recreated or replaced): it must reload the snapshot (Q-1-63).
        sink.send({ kind: 'stream.reset', stream, reason: 'compacted' });
        return () => {};
      }
    }

    let cursor = afterSeq ?? last;
    while (afterSeq !== null) {
      const events = store.readAfter(cursor, this.replayBatch);
      if (events.length === 0) break;
      const toSeq = events[events.length - 1]!.seq;
      try {
        sink.send({ kind: 'frame', stream, fromSeq: events[0]!.seq, toSeq, events });
      } catch (err) {
        this.opts.onSinkError?.(err, stream);
        return () => {};
      }
      cursor = toSeq;
    }

    const sub: Sub = { sink, pending: [], delivered: cursor, timer: undefined, closed: false };
    reg.subs.add(sub);
    return () => {
      this.close(sub);
      reg.subs.delete(sub);
    };
  }

  private publish(stream: Stream, reg: Registered, events: Event[], ctx: EmitContext): void {
    for (const sub of [...reg.subs]) {
      const fresh = events.filter((e) => e.seq === 0 || e.seq > sub.delivered);
      if (fresh.length === 0) continue;
      sub.pending.push(...fresh);
      const isCaller = ctx.clientId !== undefined && sub.sink.clientId === ctx.clientId;
      if (isCaller) this.flush(stream, reg, sub);
      else if (sub.timer === undefined) {
        sub.timer = this.opts.timers.setTimeout(() => this.flush(stream, reg, sub), this.flushMs);
      }
    }
  }

  private flush(stream: Stream, reg: Registered, sub: Sub): void {
    if (sub.timer !== undefined) {
      this.opts.timers.clearTimeout(sub.timer);
      sub.timer = undefined;
    }
    if (sub.closed || sub.pending.length === 0) return;
    const pending = sub.pending;
    sub.pending = [];
    const persisted = pending.filter((e) => e.seq > 0);
    const events = coalesceStudio(pending);
    // Volatile-only frames carry the last delivered seq so a client's resume point never moves back.
    const fromSeq = persisted[0]?.seq ?? sub.delivered;
    const toSeq = persisted[persisted.length - 1]?.seq ?? sub.delivered;
    sub.delivered = toSeq;
    try {
      sub.sink.send({ kind: 'frame', stream, fromSeq, toSeq, events });
    } catch (err) {
      this.close(sub);
      reg.subs.delete(sub);
      this.opts.onSinkError?.(err, stream);
    }
  }

  private close(sub: Sub): void {
    sub.closed = true;
    if (sub.timer !== undefined) this.opts.timers.clearTimeout(sub.timer);
    sub.timer = undefined;
    sub.pending = [];
  }
}
