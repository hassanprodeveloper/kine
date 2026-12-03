// EventStore port (03 §2, 02 §3 `event`). One store per stream: app.db and each project.db
// have their own `event` table, so seq is per stream.
import type { Event } from '@kine/schema';

export interface NewEvent {
  ts: number;
  type: string;
  entityId: string;
  data: unknown;
  /** The command that caused the event; stored in `event.command_id`, surfaced as `causedBy`. */
  commandId?: string;
}

export interface EventStore {
  /** Persists events in order and returns their seqs. Runs inside the caller's transaction. */
  append(events: NewEvent[]): number[];
  /** Up to `limit` events with seq > `seq`, ascending. */
  readAfter(seq: number, limit: number): Event[];
  /** Smallest retained seq, or null when the table holds no rows. */
  minSeq(): number | null;
  /** Highest seq ever assigned (survives compaction); 0 when none. */
  lastSeq(): number;
  /** Deletes rows with seq < `before`; returns the number deleted. */
  compact(before: number): number;
  /** First retained seq whose ts >= `ts`; `lastSeq() + 1` when there is none. */
  firstSeqAtOrAfter(ts: number): number;
}

/** 02 §6: events are kept as the last 100k rows or 30 days; older rows are compacted. */
export const COMPACT_KEEP_ROWS = 100_000;
export const COMPACT_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** Compacts to whichever of the two limits is stricter; returns rows deleted. */
export function compactByPolicy(store: EventStore, now: number): number {
  const byRows = store.lastSeq() - COMPACT_KEEP_ROWS + 1;
  const byAge = store.firstSeqAtOrAfter(now - COMPACT_KEEP_MS);
  const before = Math.max(byRows, byAge);
  return before > 1 ? store.compact(before) : 0;
}
