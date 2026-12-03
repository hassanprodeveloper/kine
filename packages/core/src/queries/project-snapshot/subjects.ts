import { SubjectRowSchema, type SubjectSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Subjects that are not soft-deleted, in creation order (Q-2-41). */
export const contributor: SnapshotContributor = {
  key: 'subjects',
  read(db): SubjectSnapshot[] {
    return db.sqlite
      .prepare('SELECT * FROM subject WHERE deleted_at IS NULL ORDER BY rowid')
      .all()
      .map((raw) => {
        const r = SubjectRowSchema.parse(raw);
        return { id: r.id, kind: r.kind, name: r.name, slug: r.slug, fields: r.fields_json, node_id: r.node_id };
      });
  },
};
