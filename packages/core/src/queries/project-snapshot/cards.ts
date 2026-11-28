import { CardRowSchema } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** The root canvas shows sheet cards (Q-2-42): `kind = 'sheet'`, not deleted, of subjects that are not soft-deleted. */
export const contributor: SnapshotContributor = {
  key: 'cards',
  read(db) {
    return db.sqlite
      .prepare(
        `SELECT c.* FROM card c JOIN look l ON l.id = c.look_id JOIN subject s ON s.id = l.subject_id
         WHERE c.kind = 'sheet' AND c.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY c.rowid`,
      )
      .all()
      .map((raw) => {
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
