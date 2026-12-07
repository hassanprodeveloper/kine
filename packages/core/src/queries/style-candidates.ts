// style.candidates (V3-T03, DL-111): ready image assets of the open film, newest first, at most 24.
import { StyleCandidatesPayloadSchema, StyleCandidatesResultSchema } from '@kine/schema';
import { kineError } from '../errors';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'style.candidates',
  payload: StyleCandidatesPayloadSchema,
  result: StyleCandidatesResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const rows = open.db.sqlite
      .prepare("SELECT id, created_at AS createdAt, width, height FROM asset WHERE kind = 'image' AND state = 'ready' ORDER BY created_at DESC, id DESC LIMIT 24")
      .all() as { id: string; createdAt: number; width: number | null; height: number | null }[];
    return { assets: rows };
  },
});
