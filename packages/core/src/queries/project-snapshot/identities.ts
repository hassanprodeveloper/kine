import { IdentityRowSchema, type IdentitySnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Identities of the looks of subjects that are not soft-deleted (Q-2-41). IDs are not secrets (03 §2). */
export const contributor: SnapshotContributor = {
  key: 'identities',
  read(db): IdentitySnapshot[] {
    return db.sqlite
      .prepare('SELECT i.* FROM identity i JOIN look l ON l.id = i.look_id JOIN subject s ON s.id = l.subject_id WHERE s.deleted_at IS NULL ORDER BY i.rowid')
      .all()
      .map((raw) => {
        const r = IdentityRowSchema.parse(raw);
        return {
          id: r.id,
          look_id: r.look_id,
          provider: r.provider,
          kind: r.kind,
          external_id: r.external_id,
          external_group_id: r.external_group_id,
          status: r.status,
          source_asset_id: r.source_asset_id,
          error: r.error_json,
          created_at: r.created_at,
          updated_at: r.updated_at,
        };
      });
  },
};
