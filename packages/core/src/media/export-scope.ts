// Export scope (10 §7): the selected take of every shot in scene order, then shot order, the order the Film node uses.
// Numbers in clip names are the current 1-based order numbers (10 §3); the take number is the take's own `number`.
import type { ExportScope } from '@kine/schema';

interface Sql {
  prepare(sql: string): { all(...a: unknown[]): unknown[] };
}

export interface ScopeEntry {
  sceneId: string;
  sceneOrder: number;
  shotId: string;
  shotOrder: number;
  takeId: string;
  takeOrder: number;
  assetId: string;
  relPath: string;
  durationSec: number;
}
/** A shot in scope that has no selected, ready take; it is left out of the export and listed in the job result. */
export interface ScopeSkip {
  sceneOrder: number;
  shotOrder: number;
  shotId: string;
}

interface Row {
  scene_id: string;
  shot_id: string;
  card_id: string | null;
  take_id: string | null;
  number: number | null;
  asset_id: string | null;
  rel_path: string | null;
  asset_ms: number | null;
  duration_sec: number;
}

export function selectedTakes(sqlite: Sql, scope: ExportScope): { entries: ScopeEntry[]; skipped: ScopeSkip[] } {
  const rows = sqlite
    .prepare(
      `SELECT sc.id AS scene_id, sh.id AS shot_id, c.id AS card_id, t.id AS take_id, t.number AS number,
              a.id AS asset_id, a.rel_path AS rel_path, a.duration_ms AS asset_ms, sh.duration_sec AS duration_sec
       FROM scene sc
       JOIN shot sh ON sh.scene_id = sc.id
       LEFT JOIN card c ON c.shot_id = sh.id AND c.kind = 'shot_video' AND c.deleted_at IS NULL
       LEFT JOIN take t ON t.id = c.selected_take_id AND t.deleted_at IS NULL
       LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
       ORDER BY sc.order_key COLLATE BINARY, sc.id, sh.order_key COLLATE BINARY, sh.id`,
    )
    .all() as Row[];
  const entries: ScopeEntry[] = [];
  const skipped: ScopeSkip[] = [];
  const sceneOrders = new Map<string, number>();
  const shotCounts = new Map<string, number>();
  for (const r of rows) {
    if (!sceneOrders.has(r.scene_id)) sceneOrders.set(r.scene_id, sceneOrders.size + 1);
    const sceneOrder = sceneOrders.get(r.scene_id)!;
    const shotOrder = (shotCounts.get(r.scene_id) ?? 0) + 1;
    shotCounts.set(r.scene_id, shotOrder);
    const inScope =
      scope.kind === 'project' || (scope.kind === 'scenes' ? scope.sceneIds.includes(r.scene_id) : r.card_id !== null && scope.cardIds.includes(r.card_id));
    if (!inScope) continue;
    if (r.take_id === null || r.asset_id === null || r.rel_path === null || r.number === null) {
      skipped.push({ sceneOrder, shotOrder, shotId: r.shot_id });
      continue;
    }
    entries.push({
      sceneId: r.scene_id,
      sceneOrder,
      shotId: r.shot_id,
      shotOrder,
      takeId: r.take_id,
      takeOrder: r.number,
      assetId: r.asset_id,
      relPath: r.rel_path,
      durationSec: r.asset_ms !== null && r.asset_ms > 0 ? r.asset_ms / 1000 : r.duration_sec,
    });
  }
  return { entries, skipped };
}
