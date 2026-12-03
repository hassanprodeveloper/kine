// shots.quote (V2-T06): what shots.generateDrafts would cost: one take per not-generated video card of the node.
import { QuoteSchema, ShotsQuotePayloadSchema } from '@kine/schema';
import { resolveVideoModelFor } from '../domain/video-model';
import { kineError } from '../errors';
import { quoteFor } from '../quotes/quote';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'shots.quote',
  payload: ShotsQuotePayloadSchema,
  result: QuoteSchema,
  stream: 'project',
  handle(ctx, { shotsNodeId }) {
    const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    const sqlite = open.db.sqlite;
    if (sqlite.prepare("SELECT id FROM node WHERE id = ? AND type = 'shots'").get(shotsNodeId) === undefined) throw kineError('invalid_request', `unknown Shots node ${shotsNodeId}`, { at: ctx.now });
    const rows = sqlite
      .prepare("SELECT s.model_id FROM card c JOIN shot s ON s.id = c.shot_id WHERE c.node_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL AND c.take_count = 0")
      .all(shotsNodeId) as { model_id: string | null }[];
    const byModel = new Map<string, { manifest: ReturnType<typeof resolveVideoModelFor>; takes: number }>();
    for (const r of rows) {
      const manifest = resolveVideoModelFor(ctx.engine, sqlite, r.model_id);
      const cur = byModel.get(manifest.id);
      if (cur === undefined) byModel.set(manifest.id, { manifest, takes: 1 });
      else cur.takes += 1;
    }
    return quoteFor([...byModel.values()].map((v) => ({ label: v.manifest.displayName, ...v })));
  },
});
