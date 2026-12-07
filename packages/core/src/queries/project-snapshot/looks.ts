import { LookRowSchema, type LookSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Looks of the subjects that are not soft-deleted, in creation order (Q-2-41). */
export const contributor: SnapshotContributor = {
  key: 'looks',
  read(db): LookSnapshot[] {
    return db.sqlite
      .prepare('SELECT l.* FROM look l JOIN subject s ON s.id = l.subject_id WHERE s.deleted_at IS NULL ORDER BY l.rowid')
      .all()
      .map((raw) => {
        const r = LookRowSchema.parse(raw);
        return {
          id: r.id,
          subject_id: r.subject_id,
          name: r.name,
          slug: r.slug,
          description: r.description,
          locked_sheet_asset_id: r.locked_sheet_asset_id,
          locked_at: r.locked_at,
          voice_ref_asset_id: r.voice_ref_asset_id,
          derived_from_look_id: r.derived_from_look_id,
          panel_crops: r.panel_crops_json,
          variant_kind: r.variant_kind,
        };
      });
  },
};
