// stylePolicyOf (DL-104): the one reader of `project.style_policy_json`. The V7 prompt formatter reads it (05 §6 "Style text per target").
// Missing row, missing column value or corrupt JSON read as both on.
import type { SqliteDb } from '../db/sqlite';
import { DEFAULT_STYLE_POLICY, parseStylePolicyJson, type StylePolicy } from '@kine/schema';

export function stylePolicyOf(sqlite: SqliteDb): StylePolicy {
  const row = sqlite.prepare('SELECT style_policy_json AS p FROM project').get() as { p: string | null } | undefined;
  return row === undefined ? { ...DEFAULT_STYLE_POLICY } : parseStylePolicyJson(row.p);
}
