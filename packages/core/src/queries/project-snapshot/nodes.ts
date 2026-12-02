import { NodeRowSchema, type NodeSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Nodes of the root canvas (Q-1-50); there are no scene sub-canvases (W22). A legacy `style` row
 * (W1: no Style node) can stay in an older project's DB but never reaches the canvas.
 */
export const contributor: SnapshotContributor = {
  key: 'nodes',
  read(db): NodeSnapshot[] {
    // Legacy `sheet` rows stay in the DB but never reach the canvas (DL-70).
    const rows = db.sqlite
      .prepare(
        `SELECT n.* FROM node n WHERE n.canvas = 'root' AND n.type NOT IN ('style', 'sheet')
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
