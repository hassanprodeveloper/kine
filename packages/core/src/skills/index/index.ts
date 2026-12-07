// The skill index in app.db (18 §6 "Index"): scan results keyed by skill id, relevance kept across scans.
import type { FoundSkill } from '../sources/types.js';
import type { AppDb } from '../../app/db';

export type Relevance = 'pending' | 'relevant' | 'hidden';
export type Override = 'show' | 'hide';

export interface IndexRow {
  id: string;
  source: string;
  pluginName: string | null;
  name: string;
  description: string;
  path: string;
  sha256: string;
  mtime: string;
  relevance: Relevance;
  reason: string | null;
  triagedSha: string | null;
  override: Override | null;
  triagedAt: string | null;
}

export interface Counts {
  relevant: number;
  hidden: number;
  pending: number;
}

type Db = Pick<AppDb, 'sqlite'>;

const COLS = `id, source, plugin_name AS pluginName, name, description, path, sha256, mtime, relevance, reason,
  triaged_sha AS triagedSha, override, triaged_at AS triagedAt`;

/** One transaction: insert unseen ids as `pending`, re-pend changed ones (A-FB4-T02-3), drop rows of this source no longer found. */
export function syncIndex(db: Db, sourceId: string, found: FoundSkill[], now: number): void {
  void now; // reserved by the card's signature; no column stores a scan time
  const q = db.sqlite;
  const run = q.transaction(() => {
    const known = new Map((q.prepare('SELECT id, sha256 FROM skill_index WHERE source = ?').all(sourceId) as { id: string; sha256: string }[]).map((r) => [r.id, r.sha256]));
    const insert = q.prepare(
      `INSERT INTO skill_index (id, source, plugin_name, name, description, path, sha256, mtime, relevance) VALUES (@id, @source, @plugin, @name, @description, @path, @sha256, @mtime, 'pending')`,
    );
    const update = q.prepare(
      `UPDATE skill_index SET plugin_name = @plugin, name = @name, description = @description, path = @path, sha256 = @sha256, mtime = @mtime, relevance = 'pending', reason = NULL WHERE id = @id`,
    );
    const seen = new Set<string>();
    for (const f of found) {
      seen.add(f.id);
      const args = { id: f.id, source: sourceId, plugin: f.plugin, name: f.name, description: f.description, path: f.realPath, sha256: f.sha256, mtime: f.mtime };
      const prev = known.get(f.id);
      if (prev === undefined) insert.run(args);
      else if (prev !== f.sha256) update.run(args);
    }
    const del = q.prepare('DELETE FROM skill_index WHERE id = ?');
    for (const id of known.keys()) if (!seen.has(id)) del.run(id);
  });
  run();
}

export function listIndex(db: Db): IndexRow[] {
  return db.sqlite.prepare(`SELECT ${COLS} FROM skill_index ORDER BY name, path`).all() as IndexRow[];
}

/** A-FB4-T02-4: the user's override wins over the stored relevance. */
export function effectiveRelevance(row: Pick<IndexRow, 'relevance' | 'override'>): Relevance {
  return row.override === 'show' ? 'relevant' : row.override === 'hide' ? 'hidden' : row.relevance;
}

export function counts(db: Db): Counts {
  const c: Counts = { relevant: 0, hidden: 0, pending: 0 };
  for (const r of listIndex(db)) c[effectiveRelevance(r)] += 1;
  return c;
}

/** Writes the override; false when the id is unknown. */
export function setOverride(db: Db, id: string, override: Override | null): boolean {
  return db.sqlite.prepare('UPDATE skill_index SET override = ? WHERE id = ?').run(override, id).changes > 0;
}
