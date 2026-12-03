// V4-T05 (DL-V4-T09, Q-V7-9): which subject, look and slot an image or voice asset belongs to. Derived from existing rows
// (look.locked_sheet_asset_id, look.voice_ref_asset_id, take.output_asset_id of the look's sheet and companion cards); no table.
// Not wired into card.generate or the formatter.
import type { SqliteDb } from '../db/sqlite';

export type OwnerSlot = 'sheet' | 'sheet_companion' | 'voice';

export interface ImageOwner {
  subjectId: string;
  lookId: string;
  kind: string;
  name: string;
  slot: OwnerSlot;
}

export interface LookReferenceSlots {
  sheet: string | null;
  sheetCompanion: string | null;
  voice: string | null;
}

interface OwnerRow {
  subjectId: string;
  lookId: string;
  kind: string;
  name: string;
}

const OWNER_COLS = 's.id AS subjectId, l.id AS lookId, s.kind AS kind, s.name AS name';

/** The owner of an asset, or null for shot assets, unknown ids and assets of a soft-deleted subject. */
export function imageOwner(sqlite: SqliteDb, assetId: string): ImageOwner | null {
  const find = (sql: string): OwnerRow | undefined => sqlite.prepare(sql).get(assetId) as OwnerRow | undefined;
  const live = 'AND s.deleted_at IS NULL';
  const voice = find(`SELECT ${OWNER_COLS} FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.voice_ref_asset_id = ? ${live} LIMIT 1`);
  if (voice !== undefined) return { ...voice, slot: 'voice' };
  const locked = find(`SELECT ${OWNER_COLS} FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.locked_sheet_asset_id = ? ${live} LIMIT 1`);
  if (locked !== undefined) return { ...locked, slot: 'sheet' };
  const take = sqlite
    .prepare(
      `SELECT ${OWNER_COLS}, c.kind AS cardKind
       FROM take t JOIN card c ON c.id = t.card_id JOIN look l ON l.id = c.look_id JOIN subject s ON s.id = l.subject_id
       WHERE t.output_asset_id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL AND c.kind IN ('sheet', 'sheet_companion') ${live}
       ORDER BY t.created_at DESC LIMIT 1`,
    )
    .get(assetId) as (OwnerRow & { cardKind: 'sheet' | 'sheet_companion' }) | undefined;
  if (take === undefined) return null;
  const { cardKind, ...owner } = take;
  return { ...owner, slot: cardKind };
}

/** A look's reference assets by slot: locked sheet, newest ready companion sheet, voice asset. Nulls when absent or the subject is deleted. */
export function lookReferenceSlots(sqlite: SqliteDb, lookId: string): LookReferenceSlots {
  const look = sqlite
    .prepare('SELECT l.locked_sheet_asset_id AS sheet, l.voice_ref_asset_id AS voice FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL')
    .get(lookId) as { sheet: string | null; voice: string | null } | undefined;
  if (look === undefined) return { sheet: null, sheetCompanion: null, voice: null };
  const comp = sqlite
    .prepare(
      `SELECT t.output_asset_id AS id FROM take t JOIN card c ON c.id = t.card_id
       WHERE c.look_id = ? AND c.kind = 'sheet_companion' AND c.deleted_at IS NULL AND t.status = 'ready' AND t.deleted_at IS NULL AND t.output_asset_id IS NOT NULL
       ORDER BY t.created_at DESC, t.number DESC LIMIT 1`,
    )
    .get(lookId) as { id: string } | undefined;
  return { sheet: look.sheet, sheetCompanion: comp?.id ?? null, voice: look.voice };
}
