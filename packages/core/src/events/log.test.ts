import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import type { Clock } from '../host/ports';
import { EventLog, type EmitContext, type EmitInput } from './log';
import { MemoryEventStore } from './memory-store';
import { SqliteEventStore } from './sqlite-store';

const fixedClock = (t = 1000): Clock => ({ now: () => t });
const ULID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const direct = <T>(fn: () => T): T => fn();
const node = (x: number): EmitInput => ({ type: 'node.upserted', entityId: 'n1', data: { x } });
const emitTx = (log: EventLog, inputs: EmitInput[], ctx: EmitContext = {}) =>
  log.transaction(direct, () => log.emit(inputs, ctx));

describe('EventLog', () => {
  it('assigns monotonic seqs, stamps ts and causedBy, and persists', () => {
    const store = new MemoryEventStore();
    const log = new EventLog(store, { clock: fixedClock(42) });
    const a = emitTx(log, [node(1), node(2)], { commandId: ULID });
    const b = emitTx(log, [node(3)]);
    expect(a.map((e) => e.seq)).toEqual([1, 2]);
    expect(b[0]!.seq).toBe(3);
    expect(a[0]).toMatchObject({ ts: 42, causedBy: ULID });
    expect(b[0]!.causedBy).toBeUndefined();
    expect(store.readAfter(0, 10)).toHaveLength(3);
  });

  it('rejects invalid data, unknown types and volatile types on emit', () => {
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const bad = (i: EmitInput) => () => emitTx(log, [i]);
    expect(bad({ type: 'node.upserted', entityId: 'n', data: { url: 'x' } as never })).toThrow(/invalid/);
    expect(bad({ type: 'nope' as never, entityId: 'n', data: {} as never })).toThrow(/unknown/);
    expect(bad({ type: 'llm.progress', entityId: 'r', data: { runId: 'r', phase: 'p' } })).toThrow(/volatile/);
  });

  it('throws an internal KineError when emit is called outside a transaction', () => {
    const store = new MemoryEventStore();
    const log = new EventLog(store, { clock: fixedClock() });
    let caught: unknown;
    try {
      log.emit([node(1)]);
    } catch (e) {
      caught = e;
    }
    expect(caught).toMatchObject({ name: 'KineErrorException', kine: { code: 'internal' } });
    expect(store.lastSeq()).toBe(0);
  });

  it('fires listeners only after the transaction body returns', () => {
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const seen: number[] = [];
    log.on('node.upserted', (e) => seen.push(e.seq));
    log.transaction(direct, () => {
      log.emit([node(1)]);
      expect(seen).toEqual([]);
    });
    expect(seen).toEqual([1]);
  });

  it('fires no listener and persists nothing when the transaction rolls back (sqlite)', () => {
    const db = new Database(':memory:');
    db.exec(`CREATE TABLE event (seq INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, type TEXT NOT NULL,
      entity_id TEXT NOT NULL, payload_json TEXT NOT NULL, command_id TEXT)`);
    const store = new SqliteEventStore(db);
    const log = new EventLog(store, { clock: fixedClock() });
    const seen: number[] = [];
    log.on('node.upserted', (e) => seen.push(e.seq));
    const run = <T>(fn: () => T): T => db.transaction(fn)();
    expect(() =>
      log.transaction(run, () => {
        log.emit([node(1)]);
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(seen).toEqual([]);
    expect(store.readAfter(0, 10)).toEqual([]);
    log.transaction(run, () => log.emit([node(2)]));
    expect(seen).toEqual([1]); // only the second transaction's event (rolled-back seq is reused by sqlite)
  });

  it('a thrown body publishes nothing and the next transaction publishes only its own events', () => {
    const store = new MemoryEventStore();
    const log = new EventLog(store, { clock: fixedClock() });
    const published: number[] = [];
    log.tap((evs) => published.push(...evs.map((e) => e.seq)));
    const run = <T>(fn: () => T): T => store.transaction(fn);
    expect(() =>
      log.transaction(run, () => {
        log.emit([node(1), node(2)]);
        throw new Error('x');
      }),
    ).toThrow('x');
    expect(published).toEqual([]);
    expect(store.lastSeq()).toBe(0);
    log.transaction(run, () => log.emit([node(3)]));
    expect(published).toEqual([1]);
    expect(store.readAfter(0, 10)).toHaveLength(1);
  });

  it('nested transactions publish once, at the outermost commit; an inner throw drops only its events', () => {
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const batches: number[][] = [];
    log.tap((evs) => batches.push(evs.map((e) => e.seq)));
    log.transaction(direct, () => {
      log.emit([node(1)]);
      expect(() =>
        log.transaction(direct, () => {
          log.emit([node(2)]);
          throw new Error('inner');
        }),
      ).toThrow('inner');
      log.emit([node(3)]);
      expect(batches).toEqual([]);
    });
    expect(batches).toEqual([[1], [3]]);
  });

  it('volatile events carry seq 0, are never stored and reach taps/listeners immediately', () => {
    const store = new MemoryEventStore();
    const log = new EventLog(store, { clock: fixedClock() });
    const tapped: number[] = [];
    log.tap((evs) => tapped.push(...evs.map((e) => e.seq)));
    const heard: string[] = [];
    log.on('download.progress', (e) => heard.push(e.type));
    log.emitVolatile('download.progress', 'a1', { assetId: 'a1', bytesDone: 1, bytesTotal: 2 });
    expect(tapped).toEqual([0]);
    expect(heard).toEqual(['download.progress']);
    expect(store.lastSeq()).toBe(0);
  });

  it('isolates listener errors and lets a listener emit follow-up events in its own transaction', () => {
    const errors: unknown[] = [];
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock(), onListenerError: (e) => errors.push(e) });
    log.on('node.upserted', () => {
      throw new Error('bad listener');
    });
    const second: number[] = [];
    log.on('node.upserted', (e) => {
      second.push(e.seq);
      if (e.seq === 1) emitTx(log, [node(2)]);
    });
    emitTx(log, [node(1)]);
    expect(errors).toHaveLength(2);
    expect(second).toEqual([1, 2]);
  });

  it('unsubscribes listeners', () => {
    const log = new EventLog(new MemoryEventStore(), { clock: fixedClock() });
    const seen: number[] = [];
    const off = log.on('node.upserted', (e) => seen.push(e.seq));
    off();
    emitTx(log, [node(1)]);
    expect(seen).toEqual([]);
  });
});
