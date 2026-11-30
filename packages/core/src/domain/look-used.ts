// "Look used" (ruling A-6): the look a scene uses for a subject is the frozen `scene_subject.look_id` once the scene is
// approved, else the subject's first locked look in look order, else none. `look` has no order column (`0001:33-46`); look
// ids are ULIDs, which sort by creation time, so look order is `ORDER BY look.id` (the same order migration 0002 freezes by).
import type { SceneSubjectUse } from '@kine/schema';
import type { SqliteDb } from '../../db/sqlite';

interface LookRow {
  id: string;
  name: string;
  locked_sheet_asset_id: string | null;
}

export function lookUsed(db: SqliteDb, subjectId: string, frozenLookId: string | null): SceneSubjectUse['lookUsed'] {
  const row =
    frozenLookId !== null
      ? (db.prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE id = ?').get(frozenLookId) as LookRow | undefined)
      : (db
          .prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE subject_id = ? AND locked_sheet_asset_id IS NOT NULL ORDER BY id LIMIT 1')
          .get(subjectId) as LookRow | undefined);
  return row === undefined ? null : { lookId: row.id, name: row.name, lockedAssetId: row.locked_sheet_asset_id };
}
