// scene.packPreview (V8-T09, DL-119): pack a scene's shots as they are; quote today's takes and the packed ones. Writes nothing.
import type { ModelManifest, PackGroup, Quote } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';
import { resolveVideoModelFor } from '../domain/video-model';
import { kineError } from '../errors';
import { quoteFor } from '../quotes/quote';
import { packLimitsOf } from './limits';
import { packShots, type PackUnit } from './pack';

export interface PackPreview { groups: PackGroup[]; current: Quote; packed: Quote; changed: boolean }

interface ShotRow { id: string; duration_sec: number; model_id: string | null; cuts: number; fixed: number }

export function packPreview(engine: unknown, sqlite: Pick<SqliteDb, 'prepare'>, sceneId: string): PackPreview {
  if (sqlite.prepare('SELECT id FROM scene WHERE id = ?').get(sceneId) === undefined) throw kineError('invalid_request', `unknown scene ${sceneId}`);
  const rows = sqlite.prepare(
    `SELECT s.id, s.duration_sec, s.model_id,
       (SELECT COUNT(*) FROM shot_cut sc WHERE sc.shot_id = s.id) AS cuts,
       EXISTS (SELECT 1 FROM card c WHERE c.shot_id = s.id AND c.deleted_at IS NULL AND c.take_count > 0) AS fixed
     FROM shot s WHERE s.scene_id = ? ORDER BY s.order_key`,
  ).all(sceneId) as ShotRow[];
  const manifests = new Map<string, ModelManifest>();
  const units: PackUnit[] = rows.map((r) => {
    const m = resolveVideoModelFor(engine, sqlite, r.model_id);
    manifests.set(m.id, m);
    return { id: r.id, durationSec: r.duration_sec, cuts: Math.max(1, r.cuts), modelKey: m.id, fixed: r.fixed === 1 };
  });
  // Consecutive same-model runs pack under that model's limits.
  const groups: PackGroup[] = [];
  for (let i = 0; i < units.length; ) {
    let j = i;
    while (j < units.length && units[j]!.modelKey === units[i]!.modelKey) j++;
    const modelId = units[i]!.modelKey;
    for (const g of packShots(units.slice(i, j), packLimitsOf(manifests.get(modelId)!))) {
      groups.push({ shotIds: g.unitIds, durationSec: g.durationSec, cuts: g.cuts, modelId, flags: g.flags });
    }
    i = j;
  }
  const lines = (counts: Map<string, number>) =>
    [...counts].map(([id, takes]) => ({ label: manifests.get(id)!.displayName, manifest: manifests.get(id)!, takes }));
  const cur = new Map<string, number>();
  for (const u of units) if (!u.fixed) cur.set(u.modelKey, (cur.get(u.modelKey) ?? 0) + 1);
  const pk = new Map<string, number>();
  for (const g of groups) if (!g.flags.includes('fixed')) pk.set(g.modelId, (pk.get(g.modelId) ?? 0) + 1);
  return { groups, current: quoteFor(lines(cur)), packed: quoteFor(lines(pk)), changed: groups.some((g) => g.shotIds.length > 1) };
}
