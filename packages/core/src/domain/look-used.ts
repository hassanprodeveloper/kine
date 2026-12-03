// "Look used" (ruling A-6): the look a scene uses for a subject is the frozen `scene_subject.look_id` once the scene is
// approved, else the subject's first locked look in look order, else none. `look` has no order column (`0001:33-46`); look
// ids are ULIDs, which sort by creation time, so look order is `ORDER BY look.id` (the same order migration 0002 freezes by).
import type { SceneSubjectUse } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

interface LookRow {
  id: string;
  name: string;
  locked_sheet_asset_id: string | null;
}

/** A look's newest ready sheet take asset (DL-89): sheet card of the look, take `ready` with a ready output asset. */
function newestSheetAsset(db: SqliteDb, whereSql: string, arg: string): { assetId: string; lookId: string } | null {
  const row = db
    .prepare(
      `SELECT t.output_asset_id AS assetId, c.look_id AS lookId FROM take t
       JOIN card c ON c.id = t.card_id AND c.kind = 'sheet' AND c.deleted_at IS NULL
       JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
       WHERE ${whereSql} AND t.status = 'ready' AND t.deleted_at IS NULL
       ORDER BY t.created_at DESC, t.id DESC LIMIT 1`,
    )
    .get(arg) as { assetId: string; lookId: string } | undefined;
  return row ?? null;
}

/** Locked-only (A-6, A-35): the frozen look, else the first locked look, else null. `previewAssetId` here is the locked sheet only. */
export function lookUsed(db: SqliteDb, subjectId: string, frozenLookId: string | null): SceneSubjectUse['lookUsed'] {
  const row =
    frozenLookId !== null
      ? (db.prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE id = ?').get(frozenLookId) as LookRow | undefined)
      : (db
          .prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE subject_id = ? AND locked_sheet_asset_id IS NOT NULL ORDER BY id LIMIT 1')
          .get(subjectId) as LookRow | undefined);
  if (row === undefined) return null;
  return { lookId: row.id, name: row.name, lockedAssetId: row.locked_sheet_asset_id, previewAssetId: row.locked_sheet_asset_id };
}

/**
 * DL-89 preview only (never a look choice): the look's locked sheet, else its newest ready sheet, else the subject's newest
 * ready sheet of any look. `lookId` is the look the asset belongs to (the look itself when `lookId` is given).
 */
export function previewAsset(db: SqliteDb, subjectId: string, lookId: string | null): { assetId: string; lookId: string } | null {
  if (lookId !== null) {
    const row = db.prepare('SELECT locked_sheet_asset_id FROM look WHERE id = ?').get(lookId) as { locked_sheet_asset_id: string | null } | undefined;
    if (row?.locked_sheet_asset_id) return { assetId: row.locked_sheet_asset_id, lookId };
    const own = newestSheetAsset(db, 'c.look_id = ?', lookId);
    if (own !== null) return own;
  }
  return newestSheetAsset(db, 'c.look_id IN (SELECT id FROM look WHERE subject_id = ?)', subjectId);
}
