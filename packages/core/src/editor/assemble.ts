// Auto-assembly plan: the selected ready take of every shot, scenes then shots in film order.
// Same rules as the export scope (media/export-scope.ts); `planAssembly` is pure, only `readAssemblyRows` touches SQL.

export interface AssemblyRow {
  sceneId: string;
  sceneOrderKey: string;
  sceneSlugline: string | null;
  shotId: string;
  shotOrderKey: string;
  shotDurationSec: number;
  cardId: string | null;
  cardKind: string | null;
  cardDeletedAt: number | null;
  takeId: string | null;
  takeNumber: number | null;
  takeDeletedAt: number | null;
  assetId: string | null;
  assetState: string | null;
  assetDurationMs: number | null;
}

export interface AssemblyEntry {
  sceneId: string;
  sceneNo: number;
  sceneTitle: string;
  shotId: string;
  shotNo: number;
  cardId: string;
  takeId: string;
  takeNo: number;
  assetId: string;
  durationMs: number;
}

export interface AssemblySkip {
  sceneId: string;
  sceneNo: number;
  sceneTitle: string;
  shotId: string;
  shotNo: number;
  durationMs: number;
}

interface Sql {
  prepare(sql: string): { all(...a: unknown[]): unknown[] };
}

interface RawRow {
  scene_id: string;
  scene_order_key: string;
  slugline: string | null;
  shot_id: string;
  shot_order_key: string;
  duration_sec: number;
  card_id: string | null;
  card_kind: string | null;
  card_deleted_at: number | null;
  take_id: string | null;
  take_number: number | null;
  take_deleted_at: number | null;
  asset_id: string | null;
  asset_state: string | null;
  asset_ms: number | null;
}

export function readAssemblyRows(sqlite: Sql): AssemblyRow[] {
  const rows = sqlite
    .prepare(
      `SELECT sc.id AS scene_id, sc.order_key AS scene_order_key, sc.slugline AS slugline,
              sh.id AS shot_id, sh.order_key AS shot_order_key, sh.duration_sec AS duration_sec,
              c.id AS card_id, c.kind AS card_kind, c.deleted_at AS card_deleted_at,
              t.id AS take_id, t.number AS take_number, t.deleted_at AS take_deleted_at,
              a.id AS asset_id, a.state AS asset_state, a.duration_ms AS asset_ms
       FROM scene sc
       JOIN shot sh ON sh.scene_id = sc.id
       LEFT JOIN card c ON c.shot_id = sh.id
       LEFT JOIN take t ON t.id = c.selected_take_id
       LEFT JOIN asset a ON a.id = t.output_asset_id
       ORDER BY sc.order_key COLLATE BINARY, sc.id, sh.order_key COLLATE BINARY, sh.id`,
    )
    .all() as RawRow[];
  return rows.map((r) => ({
    sceneId: r.scene_id,
    sceneOrderKey: r.scene_order_key,
    sceneSlugline: r.slugline,
    shotId: r.shot_id,
    shotOrderKey: r.shot_order_key,
    shotDurationSec: r.duration_sec,
    cardId: r.card_id,
    cardKind: r.card_kind,
    cardDeletedAt: r.card_deleted_at,
    takeId: r.take_id,
    takeNumber: r.take_number,
    takeDeletedAt: r.take_deleted_at,
    assetId: r.asset_id,
    assetState: r.asset_state,
    assetDurationMs: r.asset_ms,
  }));
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function planAssembly(rows: readonly AssemblyRow[]): { entries: AssemblyEntry[]; skipped: AssemblySkip[] } {
  const scenes = new Map<string, { key: string; slugline: string | null; shots: Map<string, { key: string; durationSec: number; rows: AssemblyRow[] }> }>();
  for (const r of rows) {
    let sc = scenes.get(r.sceneId);
    if (!sc) scenes.set(r.sceneId, (sc = { key: r.sceneOrderKey, slugline: r.sceneSlugline, shots: new Map() }));
    let sh = sc.shots.get(r.shotId);
    if (!sh) sc.shots.set(r.shotId, (sh = { key: r.shotOrderKey, durationSec: r.shotDurationSec, rows: [] }));
    sh.rows.push(r);
  }
  const entries: AssemblyEntry[] = [];
  const skipped: AssemblySkip[] = [];
  const sceneList = [...scenes].sort((a, b) => cmp(a[1].key, b[1].key) || cmp(a[0], b[0]));
  sceneList.forEach(([sceneId, sc], si) => {
    const sceneNo = si + 1;
    const sceneTitle = sc.slugline?.trim() || 'Untitled scene';
    const shotList = [...sc.shots].sort((a, b) => cmp(a[1].key, b[1].key) || cmp(a[0], b[0]));
    shotList.forEach(([shotId, sh], hi) => {
      const shotNo = hi + 1;
      const usable = sh.rows
        .filter(
          (r) =>
            r.cardId !== null && r.cardKind === 'shot_video' && r.cardDeletedAt === null &&
            r.takeId !== null && r.takeNumber !== null && r.takeDeletedAt === null &&
            r.assetId !== null && r.assetState === 'ready',
        )
        .sort((a, b) => cmp(a.cardId!, b.cardId!));
      if (usable.length === 0) {
        skipped.push({ sceneId, sceneNo, sceneTitle, shotId, shotNo, durationMs: Math.round(sh.durationSec * 1000) });
        return;
      }
      for (const r of usable) {
        const ms = r.assetDurationMs !== null && r.assetDurationMs > 0 ? r.assetDurationMs : r.shotDurationSec * 1000;
        entries.push({
          sceneId, sceneNo, sceneTitle, shotId, shotNo,
          cardId: r.cardId!, takeId: r.takeId!, takeNo: r.takeNumber!, assetId: r.assetId!,
          durationMs: Math.round(ms),
        });
      }
    });
  });
  return { entries, skipped };
}
