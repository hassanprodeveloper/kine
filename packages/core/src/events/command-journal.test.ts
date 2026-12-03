import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { MemoryCommandJournal, SqliteCommandJournal, type CommandJournal } from './command-journal';

// Test-only copy of the 02 §3 `command_log` DDL.
const DDL = `CREATE TABLE command_log (
  command_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, type TEXT NOT NULL,
  received_at INTEGER NOT NULL, result_json TEXT NOT NULL)`;

const impls: [string, () => CommandJournal][] = [
  ['memory', () => new MemoryCommandJournal()],
  [
    'sqlite',
    () => {
      const db = new Database(':memory:');
      db.exec(DDL);
      return new SqliteCommandJournal(db);
    },
  ],
];

describe.each(impls)('CommandJournal (%s)', (_n, make) => {
  const entry = (id: string, at: number, result: unknown = { ok: true }) => ({
    commandId: id,
    clientId: 'local-desktop',
    type: 'settings.update',
    receivedAt: at,
    result,
  });

  it('returns null for unknown commands and the stored entry otherwise', () => {
    const j = make();
    expect(j.get('01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBeNull();
    j.put(entry('01ARZ3NDEKTSV4RRFFQ69G5FAV', 5, { a: [1, 2] }));
    expect(j.get('01ARZ3NDEKTSV4RRFFQ69G5FAV')).toEqual(entry('01ARZ3NDEKTSV4RRFFQ69G5FAV', 5, { a: [1, 2] }));
  });

  it('first write wins (idempotent replay)', () => {
    const j = make();
    j.put(entry('01ARZ3NDEKTSV4RRFFQ69G5FAV', 1, 'first'));
    j.put(entry('01ARZ3NDEKTSV4RRFFQ69G5FAV', 2, 'second'));
    expect(j.get('01ARZ3NDEKTSV4RRFFQ69G5FAV')!.result).toBe('first');
  });

  it('prunes entries received before a cutoff', () => {
    const j = make();
    j.put(entry('01ARZ3NDEKTSV4RRFFQ69G5FAA', 1));
    j.put(entry('01ARZ3NDEKTSV4RRFFQ69G5FAB', 10));
    expect(j.prune(5)).toBe(1);
    expect(j.get('01ARZ3NDEKTSV4RRFFQ69G5FAA')).toBeNull();
    expect(j.get('01ARZ3NDEKTSV4RRFFQ69G5FAB')).not.toBeNull();
  });
});
