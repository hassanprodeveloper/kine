import { CardRowSchema } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Sheet cards (Q-2-42): `kind = 'sheet'`, not deleted, of subjects that are not soft-deleted. Then the shot cards of every
 * scene (S2-T04d, W22), with the filter of `scene.snapshot`: cards with a `shot_id`, not deleted; by scene, then card id.
 */
export const contributor: SnapshotContributor = {
  key: 'cards',
  read(db) {
    const sheet = db.sqlite
      .prepare(
        `SELECT c.* FROM card c JOIN look l ON l.id = c.look_id JOIN subject s ON s.id = l.subject_id
         WHERE c.kind = 'sheet' AND c.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY c.rowid`,
      )
      .all();
    const shot = db.sqlite
      .prepare('SELECT c.* FROM card c JOIN shot s ON s.id = c.shot_id WHERE c.deleted_at IS NULL ORDER BY s.scene_id, c.id')
      .all();
    return [...sheet, ...shot].map((raw) => {
      const r = CardRowSchema.parse(raw);
      return {
        id: r.id,
        node_id: r.node_id,
        kind: r.kind,
        look_id: r.look_id,
        shot_id: r.shot_id,
        selected_take_id: r.selected_take_id,
        current_take_id: r.current_take_id,
        take_count: r.take_count,
      };
    });
  },
};
