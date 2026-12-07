// take.approve (03 §3, W24, C13): selects the take on its card and approves the shot: `card.selected_take_id`,
// `take.approved_at`, `shot.approved_at`, `shot.status = 'approved'`. Only a `ready` take can be approved. It starts no
// job, attempt or take; a chained card waiting on this shot stops waiting through its display state (W23).
import { TakeApprovePayloadSchema, TakeApproveResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { markNextChainedStale } from './select';
import { syncShotStage } from '../../stages/shot-stage';
import { carryContinuityOn, invalidateForChain } from '../../stages/invalidate';

interface Row { kind: string; card_id: string; status: string; approved_at: number | null; shot_id: string | null; shot_status: string | null }

export const command = defineCommand({
  type: 'take.approve',
  payload: TakeApprovePayloadSchema,
  result: TakeApproveResultSchema,
  stream: 'project',
  handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite
        .prepare(
          'SELECT c.kind, t.card_id, t.status, t.approved_at, c.shot_id, s.status AS shot_status FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN shot s ON s.id = c.shot_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL',
        )
        .get(takeId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
      if (row.shot_id === null) throw kineError('invalid_request', `take ${takeId} belongs to a card without a shot`, { at: ctx.now });
      const selected = (tx.sqlite.prepare('SELECT selected_take_id AS s FROM card WHERE id = ?').get(row.card_id) as { s: string | null }).s;
      const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
      if (row.kind === 'keyframe_start' || row.kind === 'keyframe_end') {
        // V14-T01: a keyframe is approved like any take, but the shot's own approval is untouched.
        if (row.status !== 'ready') throw kineError('invalid_request', `take ${takeId} is ${row.status}; only a ready take can be approved`, { at: ctx.now });
        if (row.approved_at !== null && selected === takeId) return { takeId, cardId: row.card_id, outcome: 'already_approved' as const };
        const earlier = tx.sqlite.prepare('SELECT id FROM take WHERE card_id = ? AND approved_at IS NOT NULL AND id <> ?').all(row.card_id, takeId) as { id: string }[];
        tx.sqlite.prepare('UPDATE take SET approved_at = NULL WHERE card_id = ? AND id <> ?').run(row.card_id, takeId);
        tx.sqlite.prepare('UPDATE take SET approved_at = ? WHERE id = ?').run(ctx.now, takeId);
        tx.sqlite.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(takeId, row.card_id);
        open.events.emit(
          [
            ...earlier.map((b) => ({ type: 'take.upserted' as const, entityId: b.id, data: { approved_at: null } })),
            { type: 'take.upserted' as const, entityId: takeId, data: { approved_at: ctx.now } },
            { type: 'card.upserted' as const, entityId: row.card_id, data: { selected_take_id: takeId } },
          ],
          emitCtx,
        );
        return { takeId, cardId: row.card_id, outcome: 'approved' as const };
      }
      if (row.approved_at !== null && selected === takeId && row.shot_status === 'approved') {
        return { takeId, cardId: row.card_id, outcome: 'already_approved' as const };
      }
      if (row.status !== 'ready') throw kineError('invalid_request', `take ${takeId} is ${row.status}; only a ready take can be approved`, { at: ctx.now });
      // One approved take per card: an earlier approval on the card is replaced.
      const before = tx.sqlite.prepare('SELECT id FROM take WHERE card_id = ? AND approved_at IS NOT NULL AND id <> ?').all(row.card_id, takeId) as { id: string }[];
      tx.sqlite.prepare('UPDATE take SET approved_at = NULL WHERE card_id = ? AND id <> ?').run(row.card_id, takeId);
      tx.sqlite.prepare('UPDATE take SET approved_at = ? WHERE id = ?').run(ctx.now, takeId);
      tx.sqlite.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(takeId, row.card_id);
      tx.sqlite.prepare("UPDATE shot SET approved_at = ?, status = 'approved' WHERE id = ?").run(ctx.now, row.shot_id);
      open.events.emit(
        [
          ...before.map((b) => ({ type: 'take.upserted' as const, entityId: b.id, data: { approved_at: null } })),
          { type: 'take.upserted' as const, entityId: takeId, data: { approved_at: ctx.now } },
          { type: 'card.upserted' as const, entityId: row.card_id, data: { selected_take_id: takeId } },
          { type: 'shot.upserted' as const, entityId: row.shot_id, data: { status: 'approved' as const, approved_at: ctx.now } },
        ],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      if (selected !== null && selected !== takeId) markNextChainedStale(tx, open.events, emitCtx, row.shot_id, ctx.now);
      if (ctx.projectId !== undefined) {
        const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitCtx) };
        syncShotStage(tx, env, row.shot_id, 'approve');
        // DL-109 (4): a replaced approval outdates the chained run after this shot and the next shot (results kept).
        if (before.length > 0) invalidateForChain(tx.orm, env, row.shot_id, { chain: true, continuity: carryContinuityOn(tx.sqlite) });
      }
      return { takeId, cardId: row.card_id, outcome: 'approved' as const };
    });
  },
});

export const meta = { riskClass: 'lock', requiresApproval: true, reversible: false, spend: 'none' } as const;
