import { AttemptRowSchema } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Attempts of the sheet cards' takes (Q-2-42); the error stays out, like `scene.snapshot`. Then the attempts of every scene's
 * shot-card takes (S2-T04d, W22), with the filter of `scene.snapshot`: take not deleted (the card's `deleted_at` is not
 * checked); by scene, then created, id.
 */
export const contributor: SnapshotContributor = {
  key: 'attempts',
  read(db) {
    const sheet = db.sqlite
      .prepare(
        `SELECT a.* FROM attempt a JOIN take t ON t.id = a.take_id JOIN card c ON c.id = t.card_id JOIN look l ON l.id = c.look_id
         JOIN subject s ON s.id = l.subject_id
         WHERE c.kind = 'sheet' AND c.deleted_at IS NULL AND s.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY a.created_at, a.rowid`,
      )
      .all();
    const shot = db.sqlite
      .prepare(
        `SELECT a.* FROM attempt a JOIN take t ON t.id = a.take_id JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id
         WHERE t.deleted_at IS NULL ORDER BY s.scene_id, a.created_at, a.id`,
      )
      .all();
    return [...sheet, ...shot].map((raw) => {
      const r = AttemptRowSchema.parse(raw);
      return {
        id: r.id,
        take_id: r.take_id,
        number: r.number,
        trigger: r.trigger,
        state: r.state,
        pause_reason: r.pause_reason,
        auto_retry_count: r.auto_retry_count,
        next_retry_at: r.next_retry_at,
        created_at: r.created_at,
        submitted_at: r.submitted_at,
        finished_at: r.finished_at,
      };
    });
  },
};
