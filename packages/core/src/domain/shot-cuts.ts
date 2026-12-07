// `shot_cut` rows of one shot (DL-105, V7-T02): read them ordered, or build the one cut a shot without rows would have; replace them all.
import { ShotCutSchema, type ShotCut } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

/** Shown for a cut whose action is still empty (a backfilled shot with no prompt): `ShotCut.action` is never empty. */
export const EMPTY_CUT_ACTION = 'Action not written yet';

interface CutRow { ord: number; start_sec: number; end_sec: number; framing: string | null; angle: string | null; move: string | null; action: string; dialogue: string | null; refs_json: string }
interface ShotRow { duration_sec: number; spec_json: string; prompt_override: string | null }

const parse = (json: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(json);
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const text = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** The shot's cuts ordered by `ord`; a shot with no rows gets one cut built from its spec (V7-T01 backfill rule). Null for an unknown shot. */
export function readCuts(sqlite: Pick<SqliteDb, 'prepare'>, shotId: string): ShotCut[] | null {
  const shot = sqlite.prepare('SELECT duration_sec, spec_json, prompt_override FROM shot WHERE id = ?').get(shotId) as ShotRow | undefined;
  if (shot === undefined) return null;
  const rows = sqlite.prepare('SELECT ord, start_sec, end_sec, framing, angle, move, action, dialogue, refs_json FROM shot_cut WHERE shot_id = ? ORDER BY ord').all(shotId) as CutRow[];
  if (rows.length > 0) {
    return rows.map((r) => ShotCutSchema.parse({
      ord: r.ord, startSec: r.start_sec, endSec: r.end_sec, framing: r.framing, angle: r.angle, move: r.move,
      action: r.action === '' ? EMPTY_CUT_ACTION : r.action, dialogue: r.dialogue, refs: JSON.parse(r.refs_json) as unknown,
    }));
  }
  const spec = parse(shot.spec_json);
  const action = text(spec['subjectAction']);
  return [ShotCutSchema.parse({
    ord: 1, startSec: 0, endSec: shot.duration_sec, framing: text(spec['shotSize']), angle: text(spec['cameraAngle']), move: text(spec['cameraMovement']),
    action: action !== null && action !== '' ? action : shot.prompt_override !== null && shot.prompt_override !== '' ? shot.prompt_override : EMPTY_CUT_ACTION,
    dialogue: null, refs: Array.isArray(spec['references']) ? spec['references'] : [],
  })];
}

/** Replaces every cut of the shot with `cuts` (already checked for tiling). Cut ids are `<shotId>:<ord>`, as the backfill made them. */
export function writeCuts(tx: { sqlite: Pick<SqliteDb, 'prepare'> }, shotId: string, cuts: readonly ShotCut[]): void {
  tx.sqlite.prepare('DELETE FROM shot_cut WHERE shot_id = ?').run(shotId);
  const ins = tx.sqlite.prepare('INSERT INTO shot_cut (id, shot_id, ord, start_sec, end_sec, framing, angle, move, action, dialogue, refs_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)');
  for (const c of cuts) ins.run(`${shotId}:${c.ord}`, shotId, c.ord, c.startSec, c.endSec, c.framing, c.angle, c.move, c.action, c.dialogue, JSON.stringify(c.refs));
}
