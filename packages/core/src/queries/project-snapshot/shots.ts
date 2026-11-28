import type { SnapshotContributor } from '../project-snapshot';

type Row = Record<string, unknown>;

/** Every `shot` row (S2-T04d, W22), in the shape `scene.snapshot` returns (parsed `*_json`), by scene, then `order_key`, id. */
export const contributor: SnapshotContributor = {
  key: 'shots',
  read(db) {
    return (db.sqlite.prepare('SELECT * FROM shot ORDER BY scene_id, order_key, id').all() as Row[]).map((r) => ({
      id: r['id'],
      scene_id: r['scene_id'],
      order_key: r['order_key'],
      folder_name: r['folder_name'],
      duration_sec: r['duration_sec'],
      model_id: r['model_id'],
      settings: JSON.parse(r['settings_json'] as string),
      spec: JSON.parse(r['spec_json'] as string),
      prompt_override: r['prompt_override'],
      chain_prev: r['chain_prev'] === 1,
      stale_chain_at: r['stale_chain_at'],
      status: r['status'],
      approved_at: r['approved_at'],
    }));
  },
};
