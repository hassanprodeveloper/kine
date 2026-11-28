import { NodeRowSchema, type NodeSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Nodes of the root canvas (Q-1-50); scene sub-canvases are served by `scene.snapshot`. A legacy `style` row
 * (W1: no Style node) can stay in an older project's DB but never reaches the canvas.
 */
export const contributor: SnapshotContributor = {
  key: 'nodes',
  read(db): NodeSnapshot[] {
    // The sheet node of a soft-deleted subject stays in the DB but leaves the canvas (Q-2-69).
    const rows = db.sqlite
      .prepare(
        `SELECT n.* FROM node n WHERE n.canvas = 'root' AND n.type <> 'style'
         AND NOT (n.type = 'sheet' AND EXISTS (SELECT 1 FROM subject s WHERE s.id = n.ref_id AND s.deleted_at IS NOT NULL))
         ORDER BY n.created_at, n.id`,
      )
      .all();
    return rows.map((raw) => {
      const r = NodeRowSchema.parse(raw);
      return {
        id: r.id,
        type: r.type,
        canvas: r.canvas,
        ref_id: r.ref_id,
        idem_key: r.idem_key,
        state: r.state,
        state_reason: r.state_reason_json,
        approval: r.approval,
        x: r.x,
        y: r.y,
        created_at: r.created_at,
        updated_at: r.updated_at,
      };
    });
  },
};
