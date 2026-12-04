// director.lastReview (V12-T05): the newest succeeded `director.review` run whose result file parses with the output schema, or null. Read-only.
import { readFileSync } from 'node:fs';
import { isAbsolute, join, relative } from 'node:path';
import { DirectorLastReviewPayloadSchema, DirectorLastReviewResultSchema, DirectorReviewOutputSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'director.lastReview',
  payload: DirectorLastReviewPayloadSchema,
  result: DirectorLastReviewResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const rows = open.db.sqlite
      .prepare("SELECT id, result_rel_path AS rel, finished_at AS at FROM llm_run WHERE step = 'director.review' AND status = 'succeeded' AND result_rel_path IS NOT NULL AND finished_at IS NOT NULL ORDER BY finished_at DESC, id DESC")
      .all() as { id: string; rel: string; at: number }[];
    for (const r of rows) {
      const abs = join(open.root, r.rel);
      const back = relative(open.root, abs);
      if (back.startsWith('..') || isAbsolute(back)) continue;
      try {
        const parsed = DirectorReviewOutputSchema.safeParse(JSON.parse(readFileSync(abs, 'utf8')));
        if (parsed.success) return { runId: r.id, review: parsed.data, finishedAt: r.at };
      } catch {
        /* unreadable result: skip */
      }
    }
    return null;
  },
});
