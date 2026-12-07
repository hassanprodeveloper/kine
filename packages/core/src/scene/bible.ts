// Scene bible reads and the constants block (V6-T01, spec 02 §scene). The block is the text every shot prompt of the scene reuses verbatim (V7-T03 places it).
import { SceneBibleSchema, type SceneBible } from '@kine/schema';
import type { SqliteDb } from '../db/sqlite';

/** The stored bible of a scene; null when the scene is unknown or has none. */
export function readBible(sqlite: SqliteDb, sceneId: string): SceneBible | null {
  const row = sqlite.prepare('SELECT bible_json AS j FROM scene WHERE id = ?').get(sceneId) as { j: string | null } | undefined;
  return row?.j == null ? null : SceneBibleSchema.parse(JSON.parse(row.j));
}

/** Pure: same bible, same bytes. `Present` and `Carries over` lines are left out when empty. */
export function sceneConstantsBlock(bible: SceneBible): string {
  const lines = ['Scene constants:', `Place: ${bible.place}`, `Time: ${bible.time}`, `Weather: ${bible.weather}`, `Light: ${bible.light}`];
  if (bible.present.length > 0) lines.push(`Present: ${bible.present.map((p) => p.name).join(', ')}`);
  if (bible.carriesOver.length > 0) lines.push(`Carries over: ${bible.carriesOver.join('; ')}`);
  return lines.join('\n');
}
