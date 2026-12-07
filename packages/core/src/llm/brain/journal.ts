// The film's turn journal (spec 18 §4.2, FB-R2): append-only, Kine-owned, vendor-neutral.
// Rows are only ever inserted; nothing here updates or deletes a turn.
import { ulid } from 'ulid';
import type { Database } from 'better-sqlite3';
import { writeTextAtomic } from '../../storage/atomic';

export interface TurnTokens {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface AppendTurnInput {
  /** NULL for a `replay` turn (A-FB2-T02-1). */
  sessionId: string | null;
  runId: string | null;
  step: string;
  role: 'user' | 'assistant';
  content: unknown;
  tokens?: TurnTokens | undefined;
  now: number;
}

/** Writes `context/brain/<sessionId ?? 'replay'>/<n>.json`, then inserts the `brain_turn` row; returns the row id. */
export function appendTurn(tx: { sqlite: Database }, project: { root: string }, turn: AppendTurnInput): string {
  const folder = `context/brain/${turn.sessionId ?? 'replay'}`;
  const n = (tx.sqlite.prepare('SELECT COUNT(*) AS c FROM brain_turn WHERE content_rel_path LIKE ?').get(`${folder}/%`) as { c: number }).c;
  const rel = `${folder}/${String(n).padStart(6, '0')}.json`;
  writeTextAtomic(project.root, rel, `${JSON.stringify(turn.content, null, 2) ?? 'null'}\n`);
  const id = ulid();
  tx.sqlite
    .prepare(
      'INSERT INTO brain_turn (id, session_id, run_id, step, role, content_rel_path, input_tokens, output_tokens, cache_read_tokens, cache_write_tokens, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    )
    .run(id, turn.sessionId, turn.runId, turn.step, turn.role, rel, turn.tokens?.input ?? null, turn.tokens?.output ?? null, turn.tokens?.cacheRead ?? null, turn.tokens?.cacheWrite ?? null, turn.now);
  return id;
}

/** One turn's cost: the difference of consecutive cumulative totals (18 §4.6); null when unknown, never negative. */
export function turnCost(prevTotalUsd: number | null, totalUsd: number | null): number | null {
  if (prevTotalUsd === null || totalUsd === null) return null;
  const d = totalUsd - prevTotalUsd;
  return d < 0 ? null : d;
}
