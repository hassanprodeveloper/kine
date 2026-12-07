// film.context (V17-T11): the newest film.md revision and its text; null before script approval (no revision yet).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FilmContextPayloadSchema, FilmContextResultSchema } from '@kine/schema';
import type * as z from 'zod';
import { FILM_CONTEXT_REL_PATH } from '../context/film';
import { kineError } from '../errors';
import type { OpenProject } from '../project/service';
import { defineQuery } from './define';

export function readFilmContext(open: OpenProject): z.output<typeof FilmContextResultSchema> {
  const revs = open.db.sqlite.prepare('SELECT source FROM film_context_rev ORDER BY rowid').all() as { source: 'llm' | 'user' }[];
  const last = revs[revs.length - 1];
  if (last === undefined) return null;
  try {
    return { markdown: readFileSync(join(open.root, FILM_CONTEXT_REL_PATH), 'utf8'), rev: revs.length, source: last.source };
  } catch {
    return null;
  }
}

export const query = defineQuery({
  type: 'film.context',
  payload: FilmContextPayloadSchema,
  result: FilmContextResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return readFilmContext(open);
  },
});
