// Sequence membership helpers (DL-106, DL-V5-T09; 02 `sequence`, 04 §6). Every scene writer calls `syncSequences` in its transaction.
import type { SqliteDb } from '../db/sqlite';

/** The fixed id of the sequence every scene joins in a film that has no sequences. */
export const IMPLICIT_SEQUENCE_ID = 'implicit_sequence';

export interface SequenceEvent {
  type: 'sequence.upserted';
  entityId: string;
  data: { ord?: number; status?: 'draft' | 'approved' };
}

/** The sequence a scene placed after `after` joins: `after`'s sequence; `null` (the front) the first scene's; `undefined` (the end) the last scene's. `scenes` is in `order_key` order without the moved scene. */
export function sequenceOfPlace(scenes: readonly { id: string; sequence_id: string }[], after: string | null | undefined): string {
  if (after === undefined) return scenes.at(-1)?.sequence_id ?? IMPLICIT_SEQUENCE_ID;
  if (after === null) return scenes[0]?.sequence_id ?? IMPLICIT_SEQUENCE_ID;
  return scenes.find((s) => s.id === after)?.sequence_id ?? IMPLICIT_SEQUENCE_ID;
}

/** Recomputes `ord` from each sequence's first scene (empty sequences last, ties by old `ord` then id). Returns the rows that changed. */
export function renumberSequences(sqlite: SqliteDb): { id: string; ord: number }[] {
  const rows = sqlite
    .prepare('SELECT q.id AS id, q.ord AS ord FROM sequence q LEFT JOIN scene s ON s.sequence_id = q.id GROUP BY q.id ORDER BY MIN(s.order_key) IS NULL, MIN(s.order_key), q.ord, q.id')
    .all() as { id: string; ord: number }[];
  const set = sqlite.prepare('UPDATE sequence SET ord = ? WHERE id = ?');
  const changed: { id: string; ord: number }[] = [];
  rows.forEach((r, i) => {
    if (r.ord === i) return;
    set.run(i, r.id);
    changed.push({ id: r.id, ord: i });
  });
  return changed;
}

/** Writes `status`: `approved` iff the sequence has at least one scene and all are approved (A-5). Returns the rows that changed. */
export function recomputeSequenceStatus(sqlite: SqliteDb): { id: string; status: 'draft' | 'approved' }[] {
  const rows = sqlite
    .prepare(
      `SELECT q.id AS id, q.status AS status, COUNT(s.id) AS n, COUNT(s.approved_at) AS done
       FROM sequence q LEFT JOIN scene s ON s.sequence_id = q.id GROUP BY q.id ORDER BY q.ord, q.id`,
    )
    .all() as { id: string; status: string; n: number; done: number }[];
  const set = sqlite.prepare('UPDATE sequence SET status = ? WHERE id = ?');
  const changed: { id: string; status: 'draft' | 'approved' }[] = [];
  for (const r of rows) {
    const next = r.n > 0 && r.done === r.n ? 'approved' : 'draft';
    if (next === r.status) continue;
    set.run(next, r.id);
    changed.push({ id: r.id, status: next });
  }
  return changed;
}

/** Runs both and returns one `sequence.upserted` item per changed sequence (ord and status merged). */
export function syncSequences(sqlite: SqliteDb): SequenceEvent[] {
  const byId = new Map<string, SequenceEvent>();
  const item = (id: string): SequenceEvent => {
    let e = byId.get(id);
    if (e === undefined) byId.set(id, (e = { type: 'sequence.upserted', entityId: id, data: {} }));
    return e;
  };
  for (const c of renumberSequences(sqlite)) item(c.id).data.ord = c.ord;
  for (const c of recomputeSequenceStatus(sqlite)) item(c.id).data.status = c.status;
  return [...byId.values()];
}
