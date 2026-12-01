// `shot_look` rows at split time (S4-T07, W2, A-35): each new shot gets the looks its scene uses, one row per subject
// (characters and props in `scene_subject`, plus the scene's location). The look is the one the scene uses (A-6, `lookUsed`):
// the frozen `scene_subject.look_id`, else the subject's first locked look. A subject with no locked look gets no row.
import type { SqliteDb } from '../db/sqlite';
import { lookUsed } from './look-used';

/** Writes the scene's looks used for `shotId`; returns the rows written. Idempotent (`INSERT OR IGNORE` on the PK). */
export function writeShotLooks(db: SqliteDb, sceneId: string, shotId: string): number {
  const uses = db
    .prepare(
      `SELECT ss.subject_id AS subjectId, ss.look_id AS lookId FROM scene_subject ss JOIN subject s ON s.id = ss.subject_id
       WHERE ss.scene_id = ? AND s.deleted_at IS NULL
       UNION
       SELECT s.id, NULL FROM scene sc JOIN subject s ON s.id = sc.location_subject_id
       WHERE sc.id = ? AND s.deleted_at IS NULL AND s.id NOT IN (SELECT subject_id FROM scene_subject WHERE scene_id = ?)`,
    )
    .all(sceneId, sceneId, sceneId) as { subjectId: string; lookId: string | null }[];
  const insert = db.prepare('INSERT OR IGNORE INTO shot_look (shot_id, subject_id, look_id) VALUES (?, ?, ?)');
  let written = 0;
  for (const u of uses.sort((a, b) => a.subjectId.localeCompare(b.subjectId))) {
    const look = lookUsed(db, u.subjectId, u.lookId);
    if (look !== null) written += insert.run(shotId, u.subjectId, look.lookId).changes;
  }
  return written;
}
