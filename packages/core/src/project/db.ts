import { join } from 'node:path';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import * as schema from './schema';

export type ProjectOrm = BetterSQLite3Database<typeof schema>;

export interface ProjectDb {
  readonly file: string;
  /** True when project.db was written by a newer Kine (02 §7): not migrated, `query_only` enforced. */
  readonly readOnly: boolean;
  /** Migration count after opening (= `project.schema_version`). */
  readonly schemaVersion: number;
  readonly sqlite: SqliteDb;
  readonly orm: ProjectOrm;
  close(): void;
}

export const PROJECT_DB_FILE = 'project.db';

export interface OpenProjectDbOptions {
  /** Folder of drizzle migrations: `<paths.migrations>/project` (Q-1-39, Q-1-56). */
  migrationsFolder: string;
  nativeBinding?: string;
}

/**
 * Opens `<root>/project.db`, applying pending migrations before any read (02 §7), after a
 * `VACUUM INTO project.db.bak-v<N>` backup (keep 2).
 */
export function openProjectDb(root: string, opts: OpenProjectDbOptions): ProjectDb {
  const file = join(root, PROJECT_DB_FILE);
  const sqlite = openSqlite(file, { nativeBinding: opts.nativeBinding });
  try {
    const { to, readOnly } = runMigrations(sqlite, opts.migrationsFolder, { backup: { file, keep: 2 } });
    if (readOnly) sqlite.pragma('query_only = ON');
    else if (sqlite.prepare('SELECT 1 FROM project').get() !== undefined) {
      // `project.schema_version` mirrors the migration count (02 §3).
      sqlite.prepare('UPDATE project SET schema_version = ? WHERE schema_version <> ?').run(to, to);
    }
    return { file, readOnly, schemaVersion: to, sqlite, orm: drizzle(sqlite, { schema }), close: () => sqlite.close() };
  } catch (e) {
    // runMigrations may have closed the handle itself (better-sqlite3 `Database#open`).
    if (sqlite.open) sqlite.close();
    throw e;
  }
}
