import { TrackerActivityPayloadSchema, TrackerActivityResultSchema } from '@kine/schema';
import { projects } from '../app/schema';
import type { SqliteDb } from '../db/sqlite';
import { defineQuery } from './define';

/** Attempts in `submitting`, `generating` or `downloading` (U40). */
export function countRunningAttempts(sqlite: SqliteDb): number {
  const row = sqlite.prepare("SELECT COUNT(*) AS n FROM attempt WHERE state IN ('submitting', 'generating', 'downloading')").get() as { n: number };
  return row.n;
}

export const query = defineQuery({
  type: 'tracker.activity',
  payload: TrackerActivityPayloadSchema,
  result: TrackerActivityResultSchema,
  stream: 'app',
  handle(ctx) {
    const { engine } = ctx;
    // Open projects only (as provider.list); the studio library lives in a project database, so it is counted there.
    const running = engine
      .get('appDb')
      .orm.select({ id: projects.id })
      .from(projects)
      .all()
      .reduce((n, r) => {
        const p = engine.get('projects').current(r.id);
        return p === undefined ? n : n + countRunningAttempts(p.db.sqlite);
      }, 0);
    return { running };
  },
});
