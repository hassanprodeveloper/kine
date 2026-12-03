import { CardRowSchema } from '@kine/schema';
import { waitingOn, type ChainShot } from '../../domain/chain';
import type { SnapshotContributor } from '../project-snapshot';

/**
 * Sheet cards (Q-2-42): `kind` `sheet` or `sheet_companion` (DL-98 (3)), not deleted, of subjects that are not soft-deleted. Then the shot cards of every
 * scene (S2-T04d, W22): cards with a `shot_id`, not deleted; by scene, then card id.
 */
export const contributor: SnapshotContributor = {
  key: 'cards',
  read(db) {
    const sheet = db.sqlite
      .prepare(
        `SELECT c.* FROM card c JOIN look l ON l.id = c.look_id JOIN subject s ON s.id = l.subject_id
         WHERE c.kind IN ('sheet', 'sheet_companion') AND c.deleted_at IS NULL AND s.deleted_at IS NULL ORDER BY c.rowid`,
      )
      .all();
    const shot = db.sqlite
      .prepare('SELECT c.* FROM card c JOIN shot s ON s.id = c.shot_id WHERE c.deleted_at IS NULL ORDER BY s.scene_id, c.id')
      .all();
    const shots = (db.sqlite.prepare('SELECT id, scene_id, order_key, folder_name, chain_prev, status FROM shot').all() as (Omit<ChainShot, 'chain_prev'> & { chain_prev: number })[]).map(
      (r) => ({ ...r, chain_prev: r.chain_prev === 1 }),
    );
    const byId = new Map(shots.map((x) => [x.id, x]));
    return [...sheet, ...shot].map((raw) => {
      const r = CardRowSchema.parse(raw);
      return {
        id: r.id,
        node_id: r.node_id,
        kind: r.kind,
        look_id: r.look_id,
        shot_id: r.shot_id,
        selected_take_id: r.selected_take_id,
        current_take_id: r.current_take_id,
        take_count: r.take_count,
        waitingOn: r.shot_id === null || byId.get(r.shot_id) === undefined ? null : waitingOn(byId.get(r.shot_id)!, shots),
      };
    });
  },
};
