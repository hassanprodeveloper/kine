// V9-T01: reader/writer for `take.review_json`. Emits nothing; callers emit `take.upserted`.
import { EMPTY_REVIEW_RECORD, ReviewRecordSchema, type ReviewRecord } from '@kine/schema';
import type { ProjectDb } from '../project/db';
import { kineError } from '../errors';

type Sqlite = ProjectDb['sqlite'];

function parse(raw: string | null): ReviewRecord {
  if (raw === null) return { ...EMPTY_REVIEW_RECORD };
  try {
    const r = ReviewRecordSchema.safeParse(JSON.parse(raw));
    return r.success ? r.data : { ...EMPTY_REVIEW_RECORD };
  } catch {
    return { ...EMPTY_REVIEW_RECORD };
  }
}

export function readReviewRecord(sqlite: Sqlite, takeId: string): ReviewRecord {
  const row = sqlite.prepare('SELECT review_json AS j FROM take WHERE id = ?').get(takeId) as { j: string | null } | undefined;
  return row ? parse(row.j) : { ...EMPTY_REVIEW_RECORD };
}

export function writeReviewRecord(sqlite: Sqlite, takeId: string, patch: Partial<ReviewRecord>): ReviewRecord {
  const row = sqlite.prepare('SELECT review_json AS j FROM take WHERE id = ?').get(takeId) as { j: string | null } | undefined;
  if (!row) throw kineError('invalid_request', `take ${takeId} not found`);
  const next = ReviewRecordSchema.parse({ ...parse(row.j), ...patch });
  sqlite.prepare('UPDATE take SET review_json = ? WHERE id = ?').run(JSON.stringify(next), takeId);
  return next;
}
