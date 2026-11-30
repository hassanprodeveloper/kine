// Scene row status (04 §6): not_approved, approved, in_progress, all_shots_approved.
import type { SceneDetailResult } from '@kine/schema';
import type { SqliteDb } from '../../db/sqlite';

/**
 * Not approved while `approved_at` is null. Once approved: every shot approved (and at least one shot) is
 * `all_shots_approved`; a shot that is not approved while any shot has a live take (work started) is `in_progress`;
 * otherwise `approved` (no shots node, no shots, or no take started).
 */
export function sceneStatus(db: SqliteDb, sceneId: string, approvedAt: number | null): SceneDetailResult['status'] {
  if (approvedAt === null) return 'not_approved';
  const shots = db.prepare('SELECT id, status FROM shot WHERE scene_id = ?').all(sceneId) as { id: string; status: string }[];
  if (shots.length === 0) return 'approved';
  if (shots.every((s) => s.status === 'approved')) return 'all_shots_approved';
  const started = db
    .prepare('SELECT 1 FROM take t JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id WHERE s.scene_id = ? AND t.deleted_at IS NULL LIMIT 1')
    .get(sceneId);
  return started === undefined ? 'approved' : 'in_progress';
}
