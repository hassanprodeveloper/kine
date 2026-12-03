import type { Database, Statement } from 'better-sqlite3';
import type { Event } from '@kine/schema';
import type { EventStore, NewEvent } from './store';

interface Row {
  seq: number;
  ts: number;
  type: string;
  entity_id: string;
  payload_json: string;
  command_id: string | null;
}

/** EventStore over the 02 §3 `event` table (seq INTEGER PK AUTOINCREMENT, ts, type, entity_id, payload_json, command_id). */
export class SqliteEventStore implements EventStore {
  private readonly insert: Statement;
  private readonly selectAfter: Statement;
  private readonly selectMin: Statement;
  private readonly selectSequence: Statement;
  private readonly selectMax: Statement;
  private readonly deleteBefore: Statement;
  private readonly selectSinceTs: Statement;

  constructor(db: Database) {
    this.insert = db.prepare(
      'INSERT INTO event (ts, type, entity_id, payload_json, command_id) VALUES (?, ?, ?, ?, ?)',
    );
    this.selectAfter = db.prepare(
      'SELECT seq, ts, type, entity_id, payload_json, command_id FROM event WHERE seq > ? ORDER BY seq LIMIT ?',
    );
    this.selectMin = db.prepare('SELECT MIN(seq) AS v FROM event');
    this.selectSequence = db.prepare("SELECT seq AS v FROM sqlite_sequence WHERE name = 'event'");
    this.selectMax = db.prepare('SELECT MAX(seq) AS v FROM event');
    this.deleteBefore = db.prepare('DELETE FROM event WHERE seq < ?');
    this.selectSinceTs = db.prepare('SELECT MIN(seq) AS v FROM event WHERE ts >= ?');
  }

  append(events: NewEvent[]): number[] {
    return events.map((e) =>
      Number(
        this.insert.run(e.ts, e.type, e.entityId, JSON.stringify(e.data ?? null), e.commandId ?? null)
          .lastInsertRowid,
      ),
    );
  }

  readAfter(seq: number, limit: number): Event[] {
    return (this.selectAfter.all(seq, limit) as Row[]).map((r) => {
      const ev: Event = {
        seq: r.seq,
        ts: r.ts,
        type: r.type,
        entityId: r.entity_id,
        data: JSON.parse(r.payload_json) as unknown,
      };
      if (r.command_id !== null) ev.causedBy = r.command_id;
      return ev;
    });
  }

  minSeq(): number | null {
    return (this.selectMin.get() as { v: number | null }).v;
  }

  lastSeq(): number {
    // sqlite_sequence keeps the high-water mark after compaction deletes the newest rows' predecessors.
    const seqRow = this.selectSequence.get() as { v: number } | undefined;
    if (seqRow) return seqRow.v;
    return (this.selectMax.get() as { v: number | null }).v ?? 0;
  }

  compact(before: number): number {
    return this.deleteBefore.run(before).changes;
  }

  firstSeqAtOrAfter(ts: number): number {
    return (this.selectSinceTs.get(ts) as { v: number | null }).v ?? this.lastSeq() + 1;
  }
}
