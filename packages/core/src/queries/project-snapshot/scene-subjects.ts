import type { SceneSubjectSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** `scene_subject` rows of live subjects (DL-70). */
export const contributor: SnapshotContributor = {
  key: 'sceneSubjects',
  read(db): SceneSubjectSnapshot[] {
    return (
      db.sqlite
        .prepare(
          `SELECT ss.scene_id AS sceneId, ss.subject_id AS subjectId FROM scene_subject ss
           JOIN subject s ON s.id = ss.subject_id WHERE s.deleted_at IS NULL ORDER BY ss.rowid`,
        )
        .all() as SceneSubjectSnapshot[]
    );
  },
};
