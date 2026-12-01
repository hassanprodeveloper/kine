import { ShotLookRowSchema, type ShotLookSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** `shot_look` rows of subjects that are not soft-deleted, by shot then subject (S4-T07, W2). */
export const contributor: SnapshotContributor = {
  key: 'shotLooks',
  read(db): ShotLookSnapshot[] {
    return db.sqlite
      .prepare('SELECT sl.* FROM shot_look sl JOIN subject s ON s.id = sl.subject_id JOIN shot h ON h.id = sl.shot_id WHERE s.deleted_at IS NULL ORDER BY sl.shot_id, sl.subject_id')
      .all()
      .map((raw) => {
        const r = ShotLookRowSchema.parse(raw);
        return { id: `${r.shot_id}:${r.subject_id}`, shot_id: r.shot_id, subject_id: r.subject_id, look_id: r.look_id };
      });
  },
};
