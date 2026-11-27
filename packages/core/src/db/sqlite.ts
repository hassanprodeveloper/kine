import Database from 'better-sqlite3';

export type SqliteDb = Database.Database;

/** Opens a SQLite file with Kine's pragmas (02 §1). `nativeBinding` = path to better_sqlite3.node (Q-1-2). */
export function openSqlite(file: string, opts: { nativeBinding?: string } = {}): SqliteDb {
  const db = opts.nativeBinding
    ? new Database(file, { nativeBinding: opts.nativeBinding })
    : new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.pragma('synchronous = NORMAL');
  db.pragma('busy_timeout = 5000');
  db.pragma('temp_store = MEMORY');
  return db;
}
