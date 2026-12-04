// Sound plan reads and writes (V12-T01, spec 02 §scene). No stage row, no invalidation: a stale entry is a lint finding (V12-T02).
import { SoundPlanSchema, type SoundPlan } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

/** The stored plan of a scene; null when the scene is unknown, has none, or the stored value is invalid (it is not rewritten). */
export function readSoundPlan(sqlite: Pick<SqliteDb, 'prepare'>, sceneId: string): SoundPlan | null {
  const row = sqlite.prepare('SELECT sound_json AS j FROM scene WHERE id = ?').get(sceneId) as { j: string | null } | undefined;
  if (row?.j == null) return null;
  try {
    const parsed = SoundPlanSchema.safeParse(JSON.parse(row.j));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Stores the plan inside the caller's transaction (`tx.sqlite`). */
export function writeSoundPlan(tx: { sqlite: Pick<SqliteDb, 'prepare'> }, sceneId: string, plan: SoundPlan): void {
  tx.sqlite.prepare('UPDATE scene SET sound_json = ? WHERE id = ?').run(JSON.stringify(plan), sceneId);
}
