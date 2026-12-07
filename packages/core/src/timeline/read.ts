// Reads the film (or one scene) from the project db and builds its timeline (V12-T03).
import { readCuts } from '../domain/shot-cuts';
import { readSoundPlan } from '../scene/sound-plan';
import type { SqliteDb } from '../db/sqlite';
import { buildTimeline } from './build';
import type { Timeline, TimelineSceneInput } from './types';

export function readTimeline(sqlite: Pick<SqliteDb, 'prepare'>, opts: { sceneId?: string }): Timeline {
  const scenes = (opts.sceneId === undefined
    ? sqlite.prepare('SELECT id FROM scene ORDER BY order_key, id').all()
    : sqlite.prepare('SELECT id FROM scene WHERE id = ?').all(opts.sceneId)) as { id: string }[];
  const input: TimelineSceneInput[] = scenes.map((s) => {
    const shots = sqlite.prepare('SELECT id, duration_sec AS d FROM shot WHERE scene_id = ? ORDER BY order_key, id').all(s.id) as { id: string; d: number }[];
    return {
      id: s.id,
      sound: readSoundPlan(sqlite, s.id),
      shots: shots.map((sh) => ({
        id: sh.id,
        durationSec: sh.d,
        cuts: (readCuts(sqlite, sh.id) ?? []).map((c) => ({ ord: c.ord, startSec: c.startSec, endSec: c.endSec, dialogue: c.dialogue })),
      })),
    };
  });
  return buildTimeline({ scenes: input });
}
