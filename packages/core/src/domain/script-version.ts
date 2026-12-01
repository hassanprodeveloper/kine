// The script version new scenes are cut from (migration 0002): the project's locked version, else the approved one, else NULL.
import type { SqliteDb } from '../db/sqlite';

export function approvedScriptVersionId(sqlite: SqliteDb): string | null {
  const locked = sqlite.prepare('SELECT script_locked_version_id AS v FROM project').get() as { v: string | null } | undefined;
  if (locked?.v != null) return locked.v;
  const approved = sqlite.prepare('SELECT id FROM script_version WHERE approved_at IS NOT NULL ORDER BY version DESC').get() as { id: string } | undefined;
  return approved?.id ?? null;
}
