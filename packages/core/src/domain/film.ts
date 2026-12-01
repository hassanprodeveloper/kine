// Film (W26, W27): there is no film table. A Film row is derived: one per scene that has a Shots node, listing the selected
// take of each shot in scene (`order_key`), then shot (`order_key`) order. Also the node-first ensure of the Film and Video
// editor nodes (ruling A-10, review 2 m6): idempotent through `film:root` / `editor:root`, and a no-op until a Shots node exists.
import { EDITOR_NODE_POS, FILM_NODE_POS } from './layout';
import { ensureNode, type EnsureNodeCtx } from './node';
import type { ProjectTx } from '../project/hooks';

export interface FilmClip {
  shotId: string;
  takeId: string;
  /** The selected take's output asset (null while it has none). */
  assetId: string | null;
  durationSec: number;
}

export interface FilmRow {
  sceneId: string;
  /** Selected takes only, in shot order. */
  clips: FilmClip[];
  /** Shots of the scene (selected or not). */
  shotCount: number;
  seconds: number;
}

/** Rows for every scene with a Shots node, from the selected take of each shot's video card. Reads only; no clock. */
export function filmRows(db: Pick<ProjectTx['sqlite'], 'prepare'>): FilmRow[] {
  const scenes = db.prepare('SELECT id FROM scene WHERE shots_node_id IS NOT NULL ORDER BY order_key, id').all() as { id: string }[];
  const shots = db
    .prepare(
      `SELECT h.id AS shotId, h.scene_id AS sceneId, h.duration_sec AS dur, t.id AS takeId, t.output_asset_id AS assetId
       FROM shot h
       LEFT JOIN card c ON c.shot_id = h.id AND c.kind = 'shot_video' AND c.deleted_at IS NULL
       LEFT JOIN take t ON t.id = c.selected_take_id AND t.deleted_at IS NULL
       ORDER BY h.order_key, h.id`,
    )
    .all() as { shotId: string; sceneId: string; dur: number; takeId: string | null; assetId: string | null }[];
  return scenes.map(({ id }) => {
    const own = shots.filter((s) => s.sceneId === id);
    const clips = own.filter((s) => s.takeId !== null).map((s) => ({ shotId: s.shotId, takeId: s.takeId!, assetId: s.assetId, durationSec: s.dur }));
    return { sceneId: id, clips, shotCount: own.length, seconds: clips.reduce((n, c) => n + c.durationSec, 0) };
  });
}

/**
 * Film and Video editor on the root canvas, `ready` (they have no work to prepare, so the relaunch rule leaves them alone).
 * Nothing is written while the project has no Shots node.
 */
export function ensurePipelineEndNodes(tx: ProjectTx, ctx: EnsureNodeCtx): void {
  const has = tx.sqlite.prepare("SELECT 1 AS x FROM node WHERE type = 'shots' AND canvas = 'root' LIMIT 1").get();
  if (has === undefined) return;
  ensureNode(tx, ctx, { type: 'film', canvas: 'root', refId: null, idemKey: 'film:root', state: 'ready', ...FILM_NODE_POS });
  ensureNode(tx, ctx, { type: 'editor', canvas: 'root', refId: null, idemKey: 'editor:root', state: 'ready', ...EDITOR_NODE_POS });
}
