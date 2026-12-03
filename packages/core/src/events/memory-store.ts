import type { Event } from '@kine/schema';
import type { EventStore, NewEvent } from './store';

/** In-memory EventStore for tests and for consumers that need no persistence. */
export class MemoryEventStore implements EventStore {
  private rows: Event[] = [];
  private last = 0;

  append(events: NewEvent[]): number[] {
    return events.map((e) => {
      const seq = ++this.last;
      const row: Event = { seq, ts: e.ts, type: e.type, entityId: e.entityId, data: e.data };
      if (e.commandId !== undefined) row.causedBy = e.commandId;
      this.rows.push(row);
      return seq;
    });
  }

  readAfter(seq: number, limit: number): Event[] {
    return this.rows.filter((r) => r.seq > seq).slice(0, limit);
  }

  minSeq(): number | null {
    return this.rows[0]?.seq ?? null;
  }

  lastSeq(): number {
    return this.last;
  }

  compact(before: number): number {
    const n = this.rows.length;
    this.rows = this.rows.filter((r) => r.seq >= before);
    return n - this.rows.length;
  }

  firstSeqAtOrAfter(ts: number): number {
    return this.rows.find((r) => r.ts >= ts)?.seq ?? this.last + 1;
  }

  /** Test transaction: rolls appended rows back (and the seq counter) when `fn` throws. */
  transaction<T>(fn: () => T): T {
    const rows = this.rows;
    const last = this.last;
    this.rows = [...rows];
    try {
      return fn();
    } catch (e) {
      this.rows = rows;
      this.last = last;
      throw e;
    }
  }
}
