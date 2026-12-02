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

export function lookUsed(db: SqliteDb, subjectId: string, frozenLookId: string | null): SceneSubjectUse['lookUsed'] {
  const row =
    frozenLookId !== null
      ? (db.prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE id = ?').get(frozenLookId) as LookRow | undefined)
      : (db
          .prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE subject_id = ? AND locked_sheet_asset_id IS NOT NULL ORDER BY id LIMIT 1')
          .get(subjectId) as LookRow | undefined);
  if (row !== undefined) {
    // DL-89 preview: the locked sheet, else this look's newest ready sheet, else the subject's newest ready sheet of any look.
    const preview =
      row.locked_sheet_asset_id ??
      newestSheetAsset(db, 'c.look_id = ?', row.id)?.assetId ??
      newestSheetAsset(db, 'c.look_id IN (SELECT id FROM look WHERE subject_id = ?)', subjectId)?.assetId ??
      null;
    return { lookId: row.id, name: row.name, lockedAssetId: row.locked_sheet_asset_id, previewAssetId: preview };
  }
  // No look used (nothing locked): an unlocked ready sheet still gives the row a preview, named by the look it belongs to.
  const any = newestSheetAsset(db, 'c.look_id IN (SELECT id FROM look WHERE subject_id = ?)', subjectId);
  if (any === null) return null;
  const look = db.prepare('SELECT id, name, locked_sheet_asset_id FROM look WHERE id = ?').get(any.lookId) as LookRow;
  return { lookId: look.id, name: look.name, lockedAssetId: null, previewAssetId: any.assetId };
}
