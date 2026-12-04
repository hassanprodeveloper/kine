// Continuity block (V8-T04, DL-119): the previous shot's end state, written after the scene constants block. Pure text + one reader.
import { parseEndStateJson, type TakeEndState } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

/** Pure: same end state, same bytes. An empty props list omits the `Props` line. */
export function continuityBlock(endState: Pick<TakeEndState, 'pose' | 'position' | 'light' | 'props'>): string {
  const lines = ['Continuity from the previous shot:', `Pose: ${endState.pose}`, `Position: ${endState.position}`, `Light: ${endState.light}`];
  if (endState.props.length > 0) lines.push(`Props: ${endState.props.join(', ')}`);
  return lines.join('\n');
}

/** End state of the approved shot video take of the previous shot in the same scene; null when there is none (first shot, no approved take, no end state). */
export function previousEndState(sqlite: SqliteDb, shotId: string): TakeEndState | null {
  const self = sqlite.prepare('SELECT scene_id, order_key FROM shot WHERE id = ?').get(shotId) as { scene_id: string; order_key: string } | undefined;
  if (self === undefined) return null;
  const prev = sqlite.prepare('SELECT id FROM shot WHERE scene_id = ? AND order_key < ? ORDER BY order_key DESC LIMIT 1').get(self.scene_id, self.order_key) as { id: string } | undefined;
  if (prev === undefined) return null;
  const row = sqlite
    .prepare(
      `SELECT t.end_state_json AS j FROM card c JOIN take t ON t.card_id = c.id
       WHERE c.shot_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL AND t.approved_at IS NOT NULL AND t.deleted_at IS NULL
       ORDER BY t.approved_at DESC, t.number DESC LIMIT 1`,
    )
    .get(prev.id) as { j: string | null } | undefined;
  return row === undefined ? null : parseEndStateJson(row.j);
}
