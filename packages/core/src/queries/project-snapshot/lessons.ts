import { LessonSchema, type LessonSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Every lesson of the film, any status, in creation order (V13-T04, DL-100). */
export const contributor: SnapshotContributor = {
  key: 'lessons',
  read(db): LessonSnapshot[] {
    return db.sqlite
      .prepare('SELECT * FROM lesson ORDER BY created_at, id')
      .all()
      .map((raw) => LessonSchema.parse(raw));
  },
};
