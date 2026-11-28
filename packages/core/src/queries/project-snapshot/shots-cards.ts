import type { ShotsCardsSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Shot cards per Shots node (W22, S2-T04a). A `shot_video` card belongs to `scene.shots_node_id` of its `shot.scene_id`,
 * whether its `node_id` is a legacy `shot` node of canvas `scene:<id>` or the Shots node itself. Cards come in shot
 * `order_key` order; a scene without a Shots node has no entry, a Shots node without cards an empty list.
 */
export const contributor: SnapshotContributor = {
  key: 'shotsCards',
  read(db): ShotsCardsSnapshot {
    const out: ShotsCardsSnapshot = {};
    const scenes = db.sqlite.prepare('SELECT shots_node_id FROM scene WHERE shots_node_id IS NOT NULL ORDER BY order_key, id').all() as { shots_node_id: string }[];
    for (const s of scenes) out[s.shots_node_id] = [];
    const rows = db.sqlite
      .prepare(
        `SELECT sc.shots_node_id AS shots_node_id, c.id AS card_id FROM card c
         JOIN shot h ON h.id = c.shot_id JOIN scene sc ON sc.id = h.scene_id
         WHERE c.kind = 'shot_video' AND c.deleted_at IS NULL AND sc.shots_node_id IS NOT NULL
         ORDER BY h.order_key, h.id, c.id`,
      )
      .all() as { shots_node_id: string; card_id: string }[];
    for (const r of rows) out[r.shots_node_id]!.push(r.card_id);
    return out;
  },
};
