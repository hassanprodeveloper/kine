import { NodeRowSchema, type NodeSnapshot } from '@kine/schema';
import type { SnapshotContributor } from '../project-snapshot';

/** Nodes of the root canvas (Q-1-50); scene sub-canvases are served by `scene.snapshot`. */
export const contributor: SnapshotContributor = {
  key: 'nodes',
  read(db): NodeSnapshot[] {
    const rows = db.sqlite.prepare("SELECT * FROM node WHERE canvas = 'root' ORDER BY created_at, id").all();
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
