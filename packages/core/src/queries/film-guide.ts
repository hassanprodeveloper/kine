// film.guide (DL-97 (4)): the guide as stored plus its state. `writing` while a `film.writeGuide` run is running,
// else `ready` when the newest revision is `llm` or `user`, else `basic`. All null for a film without a guide.
// The renderer refetches on `llm.run.updated` (the film.writeGuide run's status change) and after `film.updateGuide`.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as z from 'zod';
import { FilmGuidePayloadSchema, FilmGuideResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { GUIDE_REL_PATH } from '../film/guide';
import { FILM_WRITE_GUIDE_STEP_ID } from '../llm/steps/film-write-guide';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'film.guide',
  payload: FilmGuidePayloadSchema,
  result: FilmGuideResultSchema,
  stream: 'project',
  handle(ctx): z.output<typeof FilmGuideResultSchema> {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    const revs = sqlite.prepare('SELECT source FROM guide_rev ORDER BY rowid').all() as { source: 'template' | 'llm' | 'user' }[];
    const last = revs[revs.length - 1];
    if (last === undefined) return { markdown: null, rev: null, source: null, state: null };
    let markdown: string;
    try {
      markdown = readFileSync(join(open.root, GUIDE_REL_PATH), 'utf8');
    } catch {
      return { markdown: null, rev: null, source: null, state: null };
    }
    const running = sqlite.prepare("SELECT 1 FROM llm_run WHERE step = ? AND status = 'running' LIMIT 1").get(FILM_WRITE_GUIDE_STEP_ID) !== undefined;
    return { markdown, rev: revs.length, source: last.source, state: running ? 'writing' : last.source === 'template' ? 'basic' : 'ready' };
  },
});
