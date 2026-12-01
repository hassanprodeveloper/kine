import { TrackerActivityPayloadSchema, TrackerActivityResultSchema } from '@kine/schema';
import { projects } from '../app/schema';
import type { SqliteDb } from '../db/sqlite';
import { defineQuery } from './define';

/** Attempts in `submitting`, `generating` or `downloading` (U40). */
export function countRunningAttempts(sqlite: SqliteDb): number {
  const row = sqlite.prepare("SELECT COUNT(*) AS n FROM attempt WHERE state IN ('submitting', 'generating', 'downloading')").get() as { n: number };
  return row.n;
}

/** Sum over the open projects' databases (the studio library is one of them). */
export function countRunningAcross(dbs: readonly SqliteDb[]): number {
  return dbs.reduce((n, db) => n + countRunningAttempts(db), 0);
}

export const query = defineQuery({
  type: 'tracker.activity',
  payload: TrackerActivityPayloadSchema,
  result: TrackerActivityResultSchema,
  stream: 'app',
  handle(ctx) {
    const { engine } = ctx;
    // Open projects only (as provider.list); the studio library lives in a project database, so it is counted there.
    const open = engine
      .get('appDb')
      .orm.select({ id: projects.id })
      .from(projects)
      .all()
      .flatMap((r) => {
        const p = engine.get('projects').current(r.id);
        return p === undefined ? [] : [p.db.sqlite];
      });
    return { running: countRunningAcross(open) };
  },
});
