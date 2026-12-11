// E0-T04 (DL-134 (3)): the per-film editor project in the project database. Pure functions over a SqliteDb.
import { EDITOR_PROJECT_VERSION, EditorProjectSchema, emptyEditorProject, type EditorProject } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import { kineError } from '../errors';

const ROW_ID = 'editor';

/**
 * Each later document version adds exactly one step here (A-E1-1): `if (version === 1) raw = v1ToV2(raw)` and so on,
 * then the current schema parses the result. v1 → v2 (E2-T02) only adds the `placeholder` element, so the step sets `version: 2`. v2 → v3 (E3-T01a) adds `excluded: []`. v3 → v4 (E6-T01a, A-E6-1) adds only optional fields, so the step sets `version: 4`. v4 → v5 (E5-T02a, A-E5-2) adds only optional audio fields (`volume`, `retime`, `sourceAudio`, `credit`), so the step sets `version: 5`. v5 → v6 (E7-T02a, A-E7-3) adds only optional fields (`effects`, `masks`, `animations`, project `background`) and the `effect` element, so the step sets `version: 6`.
 */
export function migrateEditorDoc(raw: unknown, version: number): EditorProject {
  if (!Number.isInteger(version) || version < 1) throw kineError('invalid_request', `editor_version: ${version} is below 1`);
  if (version > EDITOR_PROJECT_VERSION) throw kineError('invalid_request', `editor_version: ${version} is newer than ${EDITOR_PROJECT_VERSION}`);
  let doc = raw;
  if (version === 1) doc = { ...(raw as Record<string, unknown>), version: 2 };
  if (version <= 2) doc = { ...(doc as Record<string, unknown>), version: 3, excluded: [] };
  if (version <= 3) doc = { ...(doc as Record<string, unknown>), version: 4 };
  if (version <= 4) doc = { ...(doc as Record<string, unknown>), version: 5 };
  if (version <= 5) doc = { ...(doc as Record<string, unknown>), version: 6 };
  return EditorProjectSchema.parse(doc);
}

function readRow(db: SqliteDb): { version: number; doc_json: string; rev: number } | undefined {
  return db.prepare('SELECT version, doc_json, rev FROM editor_project WHERE id = ?').get(ROW_ID) as { version: number; doc_json: string; rev: number } | undefined;
}

export function readEditorProject(db: SqliteDb): { project: EditorProject; rev: number } {
  const row = readRow(db);
  if (row === undefined) return { project: emptyEditorProject(), rev: 0 };
  return { project: migrateEditorDoc(JSON.parse(row.doc_json), row.version), rev: row.rev };
}

/** Runs in the caller's transaction. Returns the new rev. */
export function writeEditorProject(db: SqliteDb, project: EditorProject, baseRev: number, now: number): number {
  const stored = readRow(db)?.rev ?? 0;
  if (stored !== baseRev) throw kineError('invalid_request', `stale_rev: stored ${stored}, base ${baseRev}`, { at: now });
  const rev = baseRev + 1;
  db.prepare(
    'INSERT INTO editor_project (id, version, doc_json, rev, updated_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET version = excluded.version, doc_json = excluded.doc_json, rev = excluded.rev, updated_at = excluded.updated_at',
  ).run(ROW_ID, EDITOR_PROJECT_VERSION, JSON.stringify(project), rev, now);
  return rev;
}

/** Only ready assets are placed (CONVENTIONS). */
export function checkEditorAssets(db: SqliteDb, project: EditorProject): void {
  const stmt = db.prepare("SELECT 1 FROM asset WHERE id = ? AND state = 'ready'");
  const tracks = [project.tracks.main, ...project.tracks.overlay, ...project.tracks.audio];
  for (const t of tracks) {
    for (const el of t.elements) {
      if ((el.type === 'video' || el.type === 'image' || el.type === 'audio') && stmt.get(el.assetId) === undefined) {
        throw kineError('invalid_request', `asset_not_ready: ${el.assetId}`);
      }
    }
  }
}

export function projectFps(db: SqliteDb): 24 | 25 | 30 {
  const row = db.prepare('SELECT settings_json FROM project').get() as { settings_json: string } | undefined;
  const fps = row === undefined ? undefined : (JSON.parse(row.settings_json) as { timelineFps?: 24 | 25 | 30 }).timelineFps;
  return fps ?? 24;
}
