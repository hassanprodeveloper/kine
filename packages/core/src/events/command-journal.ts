// Idempotent command replay (03 §1): `command_log` rows, kept 7 days (02 §3).
import type { Database, Statement } from 'better-sqlite3';

export interface JournalEntry {
  commandId: string;
  clientId: string;
  type: string;
  receivedAt: number;
  /** The stored `result` envelope data (ok result or normalized error), JSON-serializable. */
  result: unknown;
}

export interface CommandJournal {
  get(commandId: string): JournalEntry | null;
  /** Records the result inside the caller's transaction; the first write for a commandId wins. */
  put(entry: JournalEntry): void;
  /** Deletes entries received before `before`; returns the number deleted. */
  prune(before: number): number;
}

export const COMMAND_LOG_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export class MemoryCommandJournal implements CommandJournal {
  private readonly entries = new Map<string, JournalEntry>();

  get(commandId: string): JournalEntry | null {
    return this.entries.get(commandId) ?? null;
  }

  put(entry: JournalEntry): void {
    if (!this.entries.has(entry.commandId)) this.entries.set(entry.commandId, entry);
  }

  prune(before: number): number {
    let n = 0;
    for (const [id, e] of this.entries) {
      if (e.receivedAt < before) {
        this.entries.delete(id);
        n++;
      }
    }
    return n;
  }
}

interface Row {
  command_id: string;
  client_id: string;
  type: string;
  received_at: number;
  result_json: string;
}

export class SqliteCommandJournal implements CommandJournal {
  private readonly selectOne: Statement;
  private readonly insert: Statement;
  private readonly deleteBefore: Statement;

  constructor(db: Database) {
    this.selectOne = db.prepare(
      'SELECT command_id, client_id, type, received_at, result_json FROM command_log WHERE command_id = ?',
    );
    this.insert = db.prepare(
      'INSERT OR IGNORE INTO command_log (command_id, client_id, type, received_at, result_json) VALUES (?, ?, ?, ?, ?)',
    );
    this.deleteBefore = db.prepare('DELETE FROM command_log WHERE received_at < ?');
  }

  get(commandId: string): JournalEntry | null {
    const r = this.selectOne.get(commandId) as Row | undefined;
    if (!r) return null;
    return {
      commandId: r.command_id,
      clientId: r.client_id,
      type: r.type,
      receivedAt: r.received_at,
      result: JSON.parse(r.result_json) as unknown,
    };
  }

  put(e: JournalEntry): void {
    this.insert.run(e.commandId, e.clientId, e.type, e.receivedAt, JSON.stringify(e.result ?? null));
  }

  prune(before: number): number {
    return this.deleteBefore.run(before).changes;
  }
}
