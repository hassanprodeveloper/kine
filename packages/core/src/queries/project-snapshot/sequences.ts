import { SequenceRowSchema, type SequenceRow } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Every sequence in `ord` order (DL-106). */
export const contributor: SnapshotContributor = {
  key: 'sequences',
  read(db): SequenceRow[] {
    return db.sqlite
      .prepare('SELECT * FROM sequence ORDER BY ord, id')
      .all()
      .map((raw) => SequenceRowSchema.parse(raw));
  },
};
