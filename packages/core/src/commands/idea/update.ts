// idea.update (V14-T05, 03 §3): saves the premise. Without `ideaId` it makes the Idea node first (04 §2), then its row.
// The idea table and the helpers below are shared by `idea.expand`, `idea.skip` and `script.generate`.
import { IdeaResultSchema, IdeaUpdatePayloadSchema, type IdeaPremise, type IdeaRow } from '@kine/schema';
import { ulid } from 'ulid';
import { IDEA_NODE_POS } from '../../domain/layout';
import { ensureNode } from '../../domain/node';
import { kineError } from '../../errors';
import type { OpenProject } from '../../project/service';
import { defineCommand, type HandlerCtx } from '../define';
import { openUnlockedProject } from '../script/paste';

export const readIdea = (open: OpenProject, ideaId: string): IdeaRow | undefined =>
  open.db.sqlite.prepare('SELECT * FROM idea WHERE id = ?').get(ideaId) as IdeaRow | undefined;

export function requireIdea(ctx: HandlerCtx, open: OpenProject, ideaId: string): IdeaRow {
  const row = readIdea(open, ideaId);
  if (row === undefined) throw kineError('invalid_request', `unknown idea ${ideaId}`, { at: ctx.now });
  return row;
}

export const premiseOf = (r: IdeaRow): IdeaPremise => ({ premise: r.premise, genre: r.genre, tone: r.tone, targetLengthMin: r.target_length_min, audience: r.audience });

export const emitOpts = (ctx: HandlerCtx) => ({ ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id });

/** The event payload of a row: every field but `id` (the entity id), so the renderer can replace the row by `node_id`. */
export const ideaEventData = (r: IdeaRow): Omit<IdeaRow, 'id'> => {
  return Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'id')) as Omit<IdeaRow, 'id'>;
};

export const command = defineCommand({
  type: 'idea.update',
  payload: IdeaUpdatePayloadSchema,
  result: IdeaResultSchema,
  stream: 'project',
  handle(ctx, { ideaId, premise }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const emit = (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitOpts(ctx));
      let row: IdeaRow;
      if (ideaId === undefined) {
        const existing = tx.sqlite.prepare('SELECT id FROM idea LIMIT 1').get() as { id: string } | undefined;
        if (existing !== undefined) throw kineError('invalid_request', 'the film already has an idea', { at: ctx.now });
        const { nodeId } = ensureNode(tx, { now: ctx.now, emit }, { type: 'idea', canvas: 'root', refId: null, idemKey: 'idea', state: 'ready', ...IDEA_NODE_POS });
        row = { id: ulid(ctx.now), node_id: nodeId, premise: '', genre: null, tone: null, target_length_min: null, audience: null, logline: null, synopsis: null, acts_json: null, updated_at: ctx.now };
        tx.sqlite
          .prepare('INSERT INTO idea (id, node_id, premise, genre, tone, target_length_min, audience, logline, synopsis, acts_json, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
          .run(row.id, row.node_id, row.premise, null, null, null, null, null, null, null, ctx.now);
      } else {
        const found = tx.sqlite.prepare('SELECT * FROM idea WHERE id = ?').get(ideaId) as IdeaRow | undefined;
        if (found === undefined) throw kineError('invalid_request', `unknown idea ${ideaId}`, { at: ctx.now });
        row = found;
      }
      const next: IdeaRow = {
        ...row,
        premise: premise.premise ?? row.premise,
        genre: premise.genre === undefined ? row.genre : premise.genre,
        tone: premise.tone === undefined ? row.tone : premise.tone,
        target_length_min: premise.targetLengthMin === undefined ? row.target_length_min : premise.targetLengthMin,
        audience: premise.audience === undefined ? row.audience : premise.audience,
        updated_at: ctx.now,
      };
      tx.sqlite
        .prepare('UPDATE idea SET premise=?, genre=?, tone=?, target_length_min=?, audience=?, updated_at=? WHERE id=?')
        .run(next.premise, next.genre, next.tone, next.target_length_min, next.audience, next.updated_at, next.id);
      emit([{ type: 'idea.upserted', entityId: next.id, data: ideaEventData(next) }]);
      return { ideaId: next.id, nodeId: next.node_id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
