import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryEventStore } from './memory-store';
import { SqliteEventStore } from './sqlite-store';
import { COMPACT_KEEP_MS, COMPACT_KEEP_ROWS, compactByPolicy, type EventStore } from './store';

// Test-only copy of the 02 §3 `event` DDL (1.08b re-runs these tests on the real migration).
const EVENT_DDL = `CREATE TABLE event (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, type TEXT NOT NULL,
  entity_id TEXT NOT NULL, payload_json TEXT NOT NULL, command_id TEXT)`;

const ev = (ts: number, type = 'node.upserted', commandId?: string) => ({
  ts,
  type,
  entityId: 'n1',
  data: { x: ts },
  ...(commandId ? { commandId } : {}),
});

type Run = <T>(fn: () => T) => T;
const stores: [string, () => { store: EventStore; tx: Run }][] = [
  ['memory', () => ({ store: new MemoryEventStore(), tx: (fn) => fn() })],
  [
    'sqlite',
    () => {
      const db = new Database(':memory:');
      db.exec(EVENT_DDL);
      return { store: new SqliteEventStore(db), tx: (fn) => db.transaction(fn)() };
    },
  ],
];

describe.each(stores)('EventStore (%s)', (_n, make) => {
  let s: EventStore;
  let tx: Run;
  beforeEach(() => {
    ({ store: s, tx } = make());
  });

  it('assigns monotonic seqs and reads after a seq with causedBy', () => {
    expect(s.lastSeq()).toBe(0);
    expect(s.minSeq()).toBeNull();
    expect(s.append([ev(1), ev(2, 'node.upserted', '01ARZ3NDEKTSV4RRFFQ69G5FAV')])).toEqual([1, 2]);
    expect(s.append([ev(3)])).toEqual([3]);
    const after1 = s.readAfter(1, 10);
    expect(after1.map((e) => e.seq)).toEqual([2, 3]);
    expect(after1[0]).toMatchObject({ type: 'node.upserted', entityId: 'n1', data: { x: 2 }, causedBy: '01ARZ3NDEKTSV4RRFFQ69G5FAV' });
    expect(after1[1]!.causedBy).toBeUndefined();
    expect(s.readAfter(0, 2).map((e) => e.seq)).toEqual([1, 2]);
    expect(s.minSeq()).toBe(1);
    expect(s.lastSeq()).toBe(3);
  });

  it('compacts rows below a seq but never reuses seqs', () => {
    s.append([ev(1), ev(2), ev(3)]);
    expect(s.compact(3)).toBe(2);
    expect(s.minSeq()).toBe(3);
    expect(s.readAfter(0, 10).map((e) => e.seq)).toEqual([3]);
    s.compact(10);
    expect(s.minSeq()).toBeNull();
    expect(s.lastSeq()).toBe(3);
    expect(s.append([ev(4)])).toEqual([4]);
  });

  it('finds the first seq at or after a timestamp', () => {
    s.append([ev(10), ev(20), ev(30)]);
    expect(s.firstSeqAtOrAfter(15)).toBe(2);
    expect(s.firstSeqAtOrAfter(99)).toBe(4);
  });

  it('compactByPolicy drops rows older than 30 days', () => {
    const now = 100 * 24 * 60 * 60 * 1000;
    s.append([ev(now - COMPACT_KEEP_MS - 1), ev(now - COMPACT_KEEP_MS), ev(now)]);
    expect(compactByPolicy(s, now)).toBe(1);
    expect(s.minSeq()).toBe(2);
  });

  it('compactByPolicy keeps nothing beyond the last 100k rows', () => {
    const now = 1000;
    // One transaction: per-row autocommit made this slow enough to hit the 5 s default under load (Q-1-74).
    tx(() => {
      for (let i = 0; i < COMPACT_KEEP_ROWS + 5; i += 5000) s.append(Array.from({ length: 5000 }, () => ev(now)));
    });
    const total = s.lastSeq();
    compactByPolicy(s, now);
    expect(s.lastSeq() - s.minSeq()! + 1).toBeLessThanOrEqual(COMPACT_KEEP_ROWS);
    expect(total).toBeGreaterThan(COMPACT_KEEP_ROWS);
  }, 30_000);
});

describe('SqliteEventStore transactions', () => {
  it('rolls appended rows back with the caller transaction', () => {
    const db = new Database(':memory:');
    db.exec(EVENT_DDL);
    const s = new SqliteEventStore(db);
    s.append([ev(1)]);
    expect(() =>
      db.transaction(() => {
        s.append([ev(2)]);
        throw new Error('boom');
      })(),
    ).toThrow('boom');
    expect(s.readAfter(0, 10).map((e) => e.seq)).toEqual([1]);
  });
});
