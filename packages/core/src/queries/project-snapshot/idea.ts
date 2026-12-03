import { IdeaRowSchema } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** The film's idea rows (V14-T05): at most one per Idea node, in creation order. */
export const contributor: SnapshotContributor = {
  key: 'ideas',
  read(db) {
    return db.sqlite
      .prepare('SELECT * FROM idea ORDER BY rowid')
      .all()
      .map((raw) => IdeaRowSchema.parse(raw));
  },
};
