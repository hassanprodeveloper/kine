// Intent dedupe (V2-T07, ST-07): a repeated generation request for the same intent returns the existing takes.
// intent key = hash(subject, prompt, model, inputs), stored in the take's `request_json.intentKey`. A take counts while it is
// queued or running (any non-terminal status) or `ready`, and until the same card gets a take with a different key
// (that supersedes it). `force: true` skips the lookup (a separate spend command).
import { createHash } from 'node:crypto';
import type { SqliteDb } from '../db/sqlite';

export interface Intent {
  subject: string;
  prompt: string;
  modelId: string;
  inputs: unknown;
}

export function intentKey({ subject, prompt, modelId, inputs }: Intent): string {
  return createHash('sha256').update(JSON.stringify([subject, prompt, modelId, inputs])).digest('hex');
}

/** The card's live takes for this key, oldest first; empty when none or when a later take superseded them. */
export function findDeduped(sqlite: SqliteDb, cardId: string, key: string): string[] {
  const rows = sqlite
    .prepare("SELECT id, status, request_json FROM take WHERE card_id = ? ORDER BY number")
    .all(cardId) as { id: string; status: string; request_json: string }[];
  const keyOf = (json: string): unknown => {
    try {
      return (JSON.parse(json) as { intentKey?: unknown }).intentKey;
    } catch {
      return undefined;
    }
  };
  let hits: string[] = [];
  for (const r of rows) {
    const k = keyOf(r.request_json);
    if (k === undefined) continue;
    if (k !== key) hits = []; // a later different intent supersedes
    else if (!['failed', 'cancelled', 'lost'].includes(r.status)) hits.push(r.id);
  }
  return hits;
}
