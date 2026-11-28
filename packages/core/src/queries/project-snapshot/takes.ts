import { TakeRowSchema } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Takes of the sheet cards, without `request_json` (Q-2-42). Then the takes of every scene's shot cards (S2-T04d, W22), with
 * the filter of `scene.snapshot`: take not deleted (the card's `deleted_at` is not checked); by scene, then created, id.
 */
export const contributor: SnapshotContributor = {
  key: 'takes',
  read(db) {
    const sheet = db.sqlite
      .prepare(
        `SELECT t.* FROM take t JOIN card c ON c.id = t.card_id JOIN look l ON l.id = c.look_id JOIN subject s ON s.id = l.subject_id
         WHERE c.kind = 'sheet' AND c.deleted_at IS NULL AND s.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.created_at, t.rowid`,
      )
      .all();
    const shot = db.sqlite
      .prepare(
        `SELECT t.* FROM take t JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id
         WHERE t.deleted_at IS NULL ORDER BY s.scene_id, t.created_at, t.id`,
      )
      .all();
    return [...sheet, ...shot].map((raw) => {
      const r = TakeRowSchema.parse(raw);
      return {
        id: r.id,
        card_id: r.card_id,
        number: r.number,
        variant_index: r.variant_index,
        kind: r.kind,
        parent_take_id: r.parent_take_id,
        model_id: r.model_id,
        provider: r.provider,
        status: r.status,
        output_asset_id: r.output_asset_id,
        approved_at: r.approved_at,
        created_at: r.created_at,
        finished_at: r.finished_at,
      };
    });
  },
};
