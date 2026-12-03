import { describe, expect, it } from 'vitest';
import type { Envelope, Stream } from '@kine/schema';
import { EventLog } from './log';
import { MemoryEventStore } from './memory-store';
import { StreamHub, type HubSink } from './stream-hub';
import type { Clock, Timers } from '../host/ports';

// Manual timers + fixed clock.
class FakeTimers implements Timers {
  now = 0;
  private next = 1;
  private readonly pending = new Map<number, { at: number; cb: () => void }>();
  setTimeout(cb: () => void, ms: number): unknown {
    const id = this.next++;
    this.pending.set(id, { at: this.now + ms, cb });
    return id;
  }
  clearTimeout(h: unknown): void {
    this.pending.delete(h as number);
  }
  get count(): number {
    return this.pending.size;
  }
  advance(ms: number): void {
    const target = this.now + ms;
    for (;;) {
      const due = [...this.pending.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.pending.delete(due[0]);
      this.now = due[1].at;
      due[1].cb();
    }
    this.now = target;
  }
}

const fixedClock = (t = 1000): Clock => ({ now: () => t });

const S: Stream = 'app';
const node = (x: number) => ({ type: 'node.upserted' as const, entityId: 'n1', data: { x } });

function setup() {
  const timers = new FakeTimers();
  const store = new MemoryEventStore();
  const log = new EventLog(store, { clock: fixedClock() });
  const hub = new StreamHub({ timers });
  hub.addStream(S, log);
  const sink = (clientId?: string) => {
    const msgs: Envelope[] = [];
    const s: HubSink = { ...(clientId ? { clientId } : {}), send: (m) => void msgs.push(m) };
    return { s, msgs };
  };
  const emit = (n: number, ctx = {}) => {
    log.transaction((f) => f(), () => log.emit([node(n)], ctx));
  };
  const seqs = (msgs: Envelope[]) =>
    msgs.flatMap((m) => (m.kind === 'frame' ? m.events.map((e) => e.seq) : [-1]));
  return { timers, store, log, hub, sink, emit, seqs };
}

describe('StreamHub', () => {
  it('batches live events into one frame within 250 ms, in seq order', () => {
    const { timers, hub, sink, emit } = setup();
    const a = sink();
    hub.subscribe(S, null, a.s);
    emit(1);
    emit(2);
    expect(a.msgs).toHaveLength(0);
    timers.advance(249);
    expect(a.msgs).toHaveLength(0);
    timers.advance(1);
    expect(a.msgs).toHaveLength(1);
    expect(a.msgs[0]).toMatchObject({ kind: 'frame', stream: S, fromSeq: 1, toSeq: 2 });
    expect(timers.count).toBe(0);
  });

  it("flushes the caller's command-caused events immediately, others stay batched", () => {
    const { timers, hub, sink, emit } = setup();
    const caller = sink('local-desktop');
    const other = sink('other');
    hub.subscribe(S, null, caller.s);
    hub.subscribe(S, null, other.s);
    emit(1, { commandId: '01ARZ3NDEKTSV4RRFFQ69G5FAV', clientId: 'local-desktop' });
    expect(caller.msgs).toHaveLength(1);
    expect(other.msgs).toHaveLength(0);
    timers.advance(250);
    expect(other.msgs).toHaveLength(1);
    expect(caller.msgs).toHaveLength(1);
  });

  it('replays after N and then goes live without gap or duplicate', () => {
    const { timers, hub, sink, emit, seqs } = setup();
    for (let i = 1; i <= 5; i++) emit(i);
    const a = sink();
    hub.subscribe(S, 2, a.s);
    expect(seqs(a.msgs)).toEqual([3, 4, 5]);
    emit(6);
    emit(7);
    timers.advance(250);
    expect(seqs(a.msgs)).toEqual([3, 4, 5, 6, 7]);
  });

  it('replays in batches of at most the replay size', () => {
    const timers = new FakeTimers();
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const hub = new StreamHub({ timers, replayBatch: 2 });
    hub.addStream(S, log);
    log.transaction((f) => f(), () => log.emit([1, 2, 3, 4, 5].map(node)));
    const msgs: Envelope[] = [];
    hub.subscribe(S, 0, { send: (m) => void msgs.push(m) });
    expect(msgs.map((m) => (m.kind === 'frame' ? [m.fromSeq, m.toSeq] : []))).toEqual([[1, 2], [3, 4], [5, 5]]);
  });

  it('never delivers an event twice when a resubscribe overlaps live events', () => {
    const { timers, hub, sink, emit, seqs } = setup();
    const a = sink();
    hub.subscribe(S, null, a.s);
    emit(1);
    timers.advance(250);
    const off = hub.subscribe(S, 1, a.s);
    off();
    emit(2);
    timers.advance(250);
    expect(seqs(a.msgs)).toEqual([1, 2]);
  });

  it('sends stream.reset when afterSeq is older than the oldest retained row - 1', () => {
    const { store, hub, sink, emit } = setup();
    for (let i = 1; i <= 10; i++) emit(i);
    store.compact(6); // retained 6..10
    const ok = sink();
    hub.subscribe(S, 5, ok.s); // 5 == minSeq-1: nothing missed
    expect(ok.msgs[0]).toMatchObject({ kind: 'frame', fromSeq: 6, toSeq: 10 });
    const stale = sink();
    hub.subscribe(S, 4, stale.s);
    expect(stale.msgs).toEqual([{ kind: 'stream.reset', stream: S, reason: 'compacted' }]);
    emit(11);
    expect(stale.msgs).toHaveLength(1); // not registered after a reset
  });

  it('resets when everything was compacted and the client is behind', () => {
    const { store, hub, sink, emit } = setup();
    emit(1);
    emit(2);
    store.compact(100);
    const a = sink();
    hub.subscribe(S, 0, a.s);
    expect(a.msgs[0]).toMatchObject({ kind: 'stream.reset', reason: 'compacted' });
    const b = sink();
    hub.subscribe(S, 2, b.s);
    expect(b.msgs).toHaveLength(0);
  });

  it('resets with reason compacted when the client is ahead of the store', () => {
    const { hub, sink } = setup();
    const a = sink();
    hub.subscribe(S, 50, a.s);
    expect(a.msgs).toEqual([{ kind: 'stream.reset', stream: S, reason: 'compacted' }]);
  });

  it('sends volatile events with seq 0 in frames, never replays them, and keeps toSeq monotonic', () => {
    const { timers, hub, sink, emit, log, store } = setup();
    emit(1);
    const a = sink();
    hub.subscribe(S, 0, a.s);
    log.emitVolatile('llm.progress', 'r1', { runId: 'r1', phase: 'thinking' });
    timers.advance(250);
    expect(a.msgs[1]).toMatchObject({ kind: 'frame', fromSeq: 1, toSeq: 1 });
    expect((a.msgs[1] as { events: { seq: number }[] }).events.map((e) => e.seq)).toEqual([0]);
    const late = sink();
    hub.subscribe(S, 0, late.s);
    expect(late.msgs).toHaveLength(1);
    expect(store.lastSeq()).toBe(1);
  });

  it('keeps persisted and volatile events together in arrival order within a frame', () => {
    const { timers, hub, sink, emit, log, seqs } = setup();
    const a = sink();
    hub.subscribe(S, null, a.s);
    emit(1);
    log.emitVolatile('download.progress', 'x', { assetId: 'x', bytesDone: 1, bytesTotal: 2 });
    emit(2);
    timers.advance(250);
    expect(a.msgs).toHaveLength(1);
    expect(seqs(a.msgs)).toEqual([1, 0, 2]);
    expect(a.msgs[0]).toMatchObject({ fromSeq: 1, toSeq: 2 });
  });

  it('unsubscribe cancels pending frames and timers', () => {
    const { timers, hub, sink, emit } = setup();
    const a = sink();
    const off = hub.subscribe(S, null, a.s);
    emit(1);
    off();
    expect(timers.count).toBe(0);
    timers.advance(500);
    expect(a.msgs).toHaveLength(0);
  });

  it('drops a subscription whose sink throws', () => {
    const timers = new FakeTimers();
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const errs: unknown[] = [];
    const hub = new StreamHub({ timers, onSinkError: (e) => errs.push(e) });
    hub.addStream(S, log);
    let calls = 0;
    hub.subscribe(S, null, {
      send: () => {
        calls++;
        throw new Error('closed port');
      },
    });
    for (const n of [1, 2]) {
      log.transaction((f) => f(), () => log.emit([node(n)]));
      timers.advance(250);
    }
    expect(calls).toBe(1);
    expect(errs).toHaveLength(1);
  });

  it('drops a sink that throws during replay and does not register it', () => {
    const timers = new FakeTimers();
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const errs: unknown[] = [];
    const hub = new StreamHub({ timers, onSinkError: (e) => errs.push(e) });
    hub.addStream(S, log);
    log.transaction((f) => f(), () => log.emit([node(1)]));
    let calls = 0;
    expect(() =>
      hub.subscribe(S, 0, {
        send: () => {
          calls++;
          throw new Error('closed');
        },
      }),
    ).not.toThrow();
    log.transaction((f) => f(), () => log.emit([node(2)]));
    timers.advance(250);
    expect(errs).toHaveLength(1);
    expect(calls).toBe(1);
  });

  it('throws an internal KineError for unknown streams', () => {
    const { hub, sink } = setup();
    expect(() => hub.subscribe('project:01ARZ3NDEKTSV4RRFFQ69G5FAV', 0, sink().s)).toThrow(/unknown stream/);
  });
});

describe('studio coalescing (H9)', () => {
  it('merges repeated studio.updated for one submission into one event per frame', () => {
    const { timers, log, hub, sink } = setup();
    const c = sink();
    hub.subscribe(S, null, c.s);
    const up = (data: object, entityId = 'sub1') => log.transaction((f) => f(), () => log.emit([{ type: 'studio.updated', entityId, data }], {}));
    up({ refineState: 'running' });
    up({ refineNote: 'n' }, 'sub2');
    up({ refineState: 'done', refinedPrompt: 'p' });
    timers.advance(250);
    const f = c.msgs[0];
    if (f?.kind !== 'frame') throw new Error('no frame');
    expect(f.events.map((e) => e.entityId)).toEqual(['sub2', 'sub1']);
    expect(f.events[1]?.data).toEqual({ refineState: 'done', refinedPrompt: 'p' });
    expect(f.toSeq).toBe(3);
  });
});
