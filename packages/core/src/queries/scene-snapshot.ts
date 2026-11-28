// scene.snapshot (03 §4): the shots canvas of one scene, read lazily when it opens. Rows come back in the shapes the
// event patches build (parsed `*_json`), takes without `request_json`.
import { SceneSnapshotPayloadSchema, SceneSnapshotResultSchema, type SceneSnapshotResult } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

type Row = Record<string, unknown>;

export const query = defineQuery({
  type: 'scene.snapshot',
  payload: SceneSnapshotPayloadSchema,
  result: SceneSnapshotResultSchema,
  stream: 'project',
  handle(ctx, { sceneId }): SceneSnapshotResult {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'project is not open', { at: ctx.now });
    const db = open.db.sqlite;
    if (db.prepare('SELECT 1 FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`, { at: ctx.now });
    const all = (sql: string): Row[] => db.prepare(sql).all(sceneId) as Row[];
    const nodes = all('SELECT * FROM node WHERE canvas = \'scene:\' || ? ORDER BY created_at, id').map((r) => ({
      id: r['id'], type: r['type'], canvas: r['canvas'], ref_id: r['ref_id'], idem_key: r['idem_key'], state: r['state'],
      state_reason: r['state_reason_json'] === null ? null : JSON.parse(r['state_reason_json'] as string),
      approval: r['approval'], x: r['x'], y: r['y'], created_at: r['created_at'], updated_at: r['updated_at'],
    }));
    const shots = all('SELECT * FROM shot WHERE scene_id = ? ORDER BY order_key, id').map((r) => ({
      id: r['id'], scene_id: r['scene_id'], order_key: r['order_key'], folder_name: r['folder_name'], duration_sec: r['duration_sec'],
      model_id: r['model_id'], settings: JSON.parse(r['settings_json'] as string), spec: JSON.parse(r['spec_json'] as string),
      prompt_override: r['prompt_override'], chain_prev: r['chain_prev'] === 1, stale_chain_at: r['stale_chain_at'], status: r['status'], approved_at: r['approved_at'],
    }));
    const cards = all('SELECT c.* FROM card c JOIN shot s ON s.id = c.shot_id WHERE s.scene_id = ? AND c.deleted_at IS NULL ORDER BY c.id').map((r) => ({
      id: r['id'], node_id: r['node_id'], kind: r['kind'], look_id: r['look_id'], shot_id: r['shot_id'],
      selected_take_id: r['selected_take_id'], current_take_id: r['current_take_id'], take_count: r['take_count'],
    }));
    const takes = all('SELECT t.* FROM take t JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id WHERE s.scene_id = ? AND t.deleted_at IS NULL ORDER BY t.created_at, t.id').map((r) => ({
      id: r['id'], card_id: r['card_id'], number: r['number'], variant_index: r['variant_index'], kind: r['kind'], parent_take_id: r['parent_take_id'],
      model_id: r['model_id'], provider: r['provider'], status: r['status'], output_asset_id: r['output_asset_id'], approved_at: r['approved_at'],
      created_at: r['created_at'], finished_at: r['finished_at'],
    }));
    const attempts = all('SELECT a.* FROM attempt a JOIN take t ON t.id = a.take_id JOIN card c ON c.id = t.card_id JOIN shot s ON s.id = c.shot_id WHERE s.scene_id = ? AND t.deleted_at IS NULL ORDER BY a.created_at, a.id').map((r) => ({
      id: r['id'], take_id: r['take_id'], number: r['number'], trigger: r['trigger'], state: r['state'], pause_reason: r['pause_reason'],
      auto_retry_count: r['auto_retry_count'], next_retry_at: r['next_retry_at'], created_at: r['created_at'], submitted_at: r['submitted_at'], finished_at: r['finished_at'],
    }));
    return { nodes, shots, cards, takes, attempts } as SceneSnapshotResult;
  },
});
