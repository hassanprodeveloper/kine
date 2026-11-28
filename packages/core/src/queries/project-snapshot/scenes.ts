import { SceneRowSchema, type SceneSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Every scene in `order_key` order (Q-1-50). */
export const contributor: SnapshotContributor = {
  key: 'scenes',
  read(db): SceneSnapshot[] {
    const rows = db.sqlite.prepare('SELECT * FROM scene ORDER BY order_key, id').all();
    return rows.map((raw) => {
      const r = SceneRowSchema.parse(raw);
      return {
        id: r.id,
        order_key: r.order_key,
        folder_name: r.folder_name,
        slugline: r.slugline,
        summary: r.summary,
        location_subject_id: r.location_subject_id,
        est_duration_sec: r.est_duration_sec,
        style_override: r.style_override_json,
        approved_at: r.approved_at,
        shots_node_id: r.shots_node_id,
        autopilot: r.autopilot_json,
      };
    });
  },
};
