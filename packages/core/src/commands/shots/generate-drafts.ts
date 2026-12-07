// shots.generateDrafts (W21, W22, W25, C13): one transaction creates a draft take + waiting attempt for every
// not-generated card of the Shots node, in script order (scene, then shot). Chained cards that still wait for their
// previous shot get nothing (W23). Only this command (on press) does it; the tracker then submits the attempts in
// the order their `attempt.updated` events were staged, under the limiter (07 §5).
import { ShotsGenerateDraftsPayloadSchema, ShotsGenerateDraftsResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { waitingOn, type ChainShot } from '../../domain/chain';
import { generateCard } from '../card/generate';
import { defineCommand } from '../define';

export const command = defineCommand({
  type: 'shots.generateDrafts',
  payload: ShotsGenerateDraftsPayloadSchema,
  result: ShotsGenerateDraftsResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const project = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
    if (project === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
    return project.tx((tx) => {
      const node = tx.sqlite.prepare("SELECT id FROM node WHERE id = ? AND type = 'shots'").get(payload.shotsNodeId);
      if (node === undefined) throw kineError('invalid_request', `unknown Shots node ${payload.shotsNodeId}`, { at: ctx.now });
      const all = tx.sqlite.prepare('SELECT id, scene_id, order_key, folder_name, chain_prev, status FROM shot').all() as (Omit<ChainShot, 'chain_prev'> & { chain_prev: number })[];
      const chain = all.map((r) => ({ ...r, chain_prev: r.chain_prev === 1 }));
      const cards = tx.sqlite
        .prepare(
          `SELECT c.id, c.shot_id FROM card c JOIN shot s ON s.id = c.shot_id JOIN scene sc ON sc.id = s.scene_id
           WHERE c.node_id = ? AND c.kind = 'shot_video' AND c.deleted_at IS NULL AND c.take_count = 0
           ORDER BY sc.order_key, s.order_key`,
        )
        .all(payload.shotsNodeId) as { id: string; shot_id: string }[];
      const submitted: { cardId: string; takeIds: string[] }[] = [];
      for (const c of cards) {
        const self = chain.find((r) => r.id === c.shot_id);
        if (self !== undefined && waitingOn(self, chain) !== null) continue;
        const g = generateCard(tx, project, ctx, { cardId: c.id });
        submitted.push({ cardId: c.id, takeIds: g.takeIds, ...(g.deduped === true ? { deduped: true as const } : {}) });
      }
      return { submitted };
    });
  },
});

export const meta = { riskClass: 'spend', requiresApproval: true, reversible: false, spend: 'quote' } as const;
