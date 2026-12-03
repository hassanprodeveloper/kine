import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import type { Paths } from '../host/ports';
import * as schema from './schema';

export interface AppDb {
  readonly file: string;
  /** True when app.db was written by a newer Kine (02 §7): not migrated, `query_only` enforced. */
  readonly readOnly: boolean;
  readonly sqlite: SqliteDb;
  readonly orm: BetterSQLite3Database<typeof schema>;
  close(): void;
}

export interface OpenAppDbOptions {
  /** Folder of drizzle migrations; default `<paths.migrations>/app` (Q-1-39, Q-1-56). */
  migrationsFolder?: string;
  nativeBinding?: string;
}

/** Opens `<userData>/app.db`, applies pending migrations (backup `app.db.bak-v<N>`, keep 2). */
export function openAppDb(paths: Paths, opts: OpenAppDbOptions = {}): AppDb {
  mkdirSync(paths.userData, { recursive: true });
  const file = join(paths.userData, 'app.db');
  const sqlite = openSqlite(file, { nativeBinding: opts.nativeBinding });
  let readOnly = false;
  try {
    ({ readOnly } = runMigrations(sqlite, opts.migrationsFolder ?? join(paths.migrations, 'app'), {
      backup: { file, keep: 2 },
    }));
    if (readOnly) sqlite.pragma('query_only = ON');
  } catch (e) {
    // runMigrations may have closed the handle itself (better-sqlite3 `Database#open`).
    if (sqlite.open) sqlite.close();
    throw e;
  }
  return { file, readOnly, sqlite, orm: drizzle(sqlite, { schema }), close: () => sqlite.close() };
}
