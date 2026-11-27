import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as z from 'zod';
import { kineError } from '../errors';
import type { SqliteDb } from './sqlite';

export interface BackupOptions {
  /** Path of the database file; backups are `<file>.bak-v<N>` (02 §7). */
  file: string;
  keep: number;
}

function appliedHashes(db: SqliteDb): string[] {
  const t = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='__drizzle_migrations'")
    .get();
  if (!t) return [];
  return (db.prepare('SELECT hash FROM __drizzle_migrations').all() as { hash: string }[]).map((r) => r.hash);
}

const JournalSchema = z.object({ entries: z.array(z.object({ tag: z.string() })) });

/** Reads the folder's journal and the sha256 of each migration SQL (drizzle's `hash`). */
function readJournal(folder: string): { count: number; hashes: Set<string> } {
  const j = join(folder, 'meta', '_journal.json');
  if (!existsSync(j)) return { count: 0, hashes: new Set() };
  try {
    const { entries } = JournalSchema.parse(JSON.parse(readFileSync(j, 'utf8')));
    const hashes = new Set(
      entries.map((e) =>
        createHash('sha256').update(readFileSync(join(folder, `${e.tag}.sql`), 'utf8')).digest('hex'),
      ),
    );
    return { count: entries.length, hashes };
  } catch (e) {
    throw kineError('internal', `migration journal unreadable in ${folder}: ${(e as Error).message}`);
  }
}

/** `VACUUM INTO '<file>.bak-v<from>'`, then keep only the newest `keep` backups. */
export function backupDb(db: SqliteDb, opts: BackupOptions & { version: number }): string {
  const target = `${opts.file}.bak-v${opts.version}`;
  if (existsSync(target)) rmSync(target);
  db.prepare('VACUUM INTO ?').run(target);
  pruneBackups(opts.file, opts.keep);
  return target;
}

function pruneBackups(file: string, keep: number): void {
  const prefix = `${basename(file)}.bak-v`;
  const found = readdirSync(dirname(file))
    .filter((n) => n.startsWith(prefix) && /^\d+$/.test(n.slice(prefix.length)))
    .map((n) => ({ n, v: Number(n.slice(prefix.length)) }))
    .sort((a, b) => b.v - a.v);
  for (const old of found.slice(keep)) rmSync(join(dirname(file), old.n));
}

/**
 * Applies pending drizzle migrations (sync). When `backup` is given and migrations are pending
 * on an existing database, backs it up first as `<file>.bak-v<from>` (02 §7).
 * Forward-only (02 §7): a database with more applied migrations than the folder, or an applied
 * hash the folder does not know, was written by a newer app: nothing is migrated and
 * `readOnly: true` is returned so the caller opens it read-only.
 */
export function runMigrations(
  db: SqliteDb,
  folder: string,
  opts: { backup?: BackupOptions } = {},
): { from: number; to: number; readOnly: boolean } {
  const applied = appliedHashes(db);
  const from = applied.length;
  const journal = readJournal(folder);
  if (from > journal.count || applied.some((h) => !journal.hashes.has(h))) {
    return { from, to: from, readOnly: true };
  }
  if (opts.backup && from > 0 && journal.count > from) {
    backupDb(db, { ...opts.backup, version: from });
  }
  migrate(drizzle(db), { migrationsFolder: folder });
  return { from, to: appliedHashes(db).length, readOnly: false };
}
