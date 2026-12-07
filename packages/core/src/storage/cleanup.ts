// Cleanup tools (10 §11): "Delete unselected takes" and "Purge proxies". Each plans first (the dry run) and only
// then moves or deletes files, so the list the user confirms is the list that is acted on.
import { existsSync, rmSync, statSync } from 'node:fs';
import type { Database } from 'better-sqlite3';
import { resolveInside } from './paths';

export interface TakeItem {
  takeId: string;
  relPath: string;
  bytes: number;
}
export interface ProxyItem {
  assetId: string;
  relPath: string;
  bytes: number;
}
export interface Plan<T> {
  items: T[];
  bytes: number;
}

const sizeOf = (root: string, rel: string, recorded: number | null): number => {
  try {
    return statSync(resolveInside(root, rel)).size;
  } catch {
    return recorded ?? 0;
  }
};
const sum = (items: Array<{ bytes: number }>): number => items.reduce((n, i) => n + i.bytes, 0);

interface TakeRow {
  id: string;
  card_id: string;
  request_json: string;
  parent_take_id: string | null;
  output_asset_id: string;
  rel_path: string;
  size_bytes: number | null;
  shot_id: string | null;
  scene_id: string | null;
}

/**
 * Takes that may be moved to the trash: ready, with a file, not selected/current on their card, not approved,
 * not a chain source (any take of a shot whose next shot chains from it), and not a reference (the parent of a
 * live take, named in another take's request, or the locked sheet of a look).
 */
export function planDeleteUnselected(db: Database, root: string, scope: 'project' | 'scene', id: string): Plan<TakeItem> {
  const rows = db
    .prepare(
      `SELECT t.id, t.card_id, t.request_json, t.parent_take_id, t.output_asset_id, a.rel_path, a.size_bytes, c.shot_id, s.scene_id
       FROM take t JOIN card c ON c.id = t.card_id JOIN asset a ON a.id = t.output_asset_id LEFT JOIN shot s ON s.id = c.shot_id
       WHERE t.deleted_at IS NULL AND c.deleted_at IS NULL AND t.status = 'ready' AND a.state != 'deleted'
         AND t.approved_at IS NULL
         AND t.id IS NOT c.selected_take_id AND t.id IS NOT c.current_take_id
       ORDER BY t.created_at, t.id`,
    )
    .all() as TakeRow[];
  const live = db.prepare('SELECT id, parent_take_id, request_json FROM take WHERE deleted_at IS NULL').all() as Array<{
    id: string;
    parent_take_id: string | null;
    request_json: string;
  }>;
  const lockedSheets = new Set((db.prepare('SELECT locked_sheet_asset_id AS a FROM look WHERE locked_sheet_asset_id IS NOT NULL').all() as Array<{ a: string }>).map((r) => r.a));
  // Chain sources: the shot just before a shot with chain_prev = 1 in the same scene.
  const shots = db.prepare('SELECT id, scene_id, order_key, chain_prev FROM shot ORDER BY scene_id, order_key').all() as Array<{
    id: string;
    scene_id: string;
    chain_prev: number;
  }>;
  const chainSources = new Set<string>();
  shots.forEach((sh, i) => {
    const prev = shots[i - 1];
    if (sh.chain_prev === 1 && prev !== undefined && prev.scene_id === sh.scene_id) chainSources.add(prev.id);
  });
  const items: TakeItem[] = [];
  for (const r of rows) {
    if (scope === 'scene' && r.scene_id !== id) continue;
    if (r.shot_id !== null && chainSources.has(r.shot_id)) continue;
    if (lockedSheets.has(r.output_asset_id)) continue;
    if (live.some((o) => o.id !== r.id && (o.parent_take_id === r.id || o.request_json.includes(r.id) || o.request_json.includes(r.output_asset_id)))) continue;
    items.push({ takeId: r.id, relPath: r.rel_path, bytes: sizeOf(root, r.rel_path, r.size_bytes) });
  }
  return { items, bytes: sum(items) };
}

/** Moves the planned files to the OS trash through `trash`, then keeps the rows with `deleted_at` / state `deleted`. */
export async function applyDeleteUnselected(
  db: Database,
  root: string,
  plan: Plan<TakeItem>,
  trash: (absPath: string) => Promise<void>,
  now: number,
): Promise<void> {
  for (const item of plan.items) {
    const abs = resolveInside(root, item.relPath);
    if (existsSync(abs)) await trash(abs);
    db.transaction(() => {
      db.prepare('UPDATE take SET deleted_at = ? WHERE id = ?').run(now, item.takeId);
      db.prepare("UPDATE asset SET state = 'deleted' WHERE id = (SELECT output_asset_id FROM take WHERE id = ?)").run(item.takeId);
    })();
  }
}

export function planPurgeProxies(db: Database, root: string): Plan<ProxyItem> {
  const rows = db.prepare("SELECT id, rel_path, size_bytes FROM asset WHERE role = 'proxy' AND state != 'deleted' ORDER BY id").all() as Array<{
    id: string;
    rel_path: string;
    size_bytes: number | null;
  }>;
  const items = rows.map((r) => ({ assetId: r.id, relPath: r.rel_path, bytes: sizeOf(root, r.rel_path, r.size_bytes) }));
  return { items, bytes: sum(items) };
}

/** Proxies are regenerable (10 §1), so the files are deleted outright and the rows set `deleted`. */
export function applyPurgeProxies(db: Database, root: string, plan: Plan<ProxyItem>): void {
  for (const item of plan.items) {
    rmSync(resolveInside(root, item.relPath), { force: true });
    db.prepare("UPDATE asset SET state = 'deleted' WHERE id = ?").run(item.assetId);
  }
}
