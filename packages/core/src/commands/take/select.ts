// take.select (DL-99 (5), plan 7.4): Accept a newer take or Restore an older one. A `ready` take of the card becomes
// both `current_take_id` and `selected_take_id`. Nothing is deleted. An approved shot stays approved only when the
// chosen take is the approved one; otherwise refused `locked`. A sheet take of a locked look goes through `look.lock`.
import { TakeSelectPayloadSchema, TakeSelectResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import type { EmitContext } from '../../events/log';
import type { ProjectTx } from '../../project/hooks';
import type { OpenProject } from '../../project/service';
import { openUnlockedProject } from '../script/paste';

/** V14-T01 (6.04): when the selected take of shot N changes, a chained shot N+1 that already has a take is marked stale. */
export function markNextChainedStale(
  tx: ProjectTx,
  events: OpenProject['events'],
  emitCtx: EmitContext,
  shotId: string,
  now: number,
): void {
  const next = tx.sqlite
    .prepare(
      `SELECT n.id FROM shot s JOIN shot n ON n.scene_id = s.scene_id AND n.order_key > s.order_key
       WHERE s.id = ? AND n.chain_prev = 1 AND EXISTS (SELECT 1 FROM card c WHERE c.shot_id = n.id AND c.kind = 'shot_video' AND c.take_count > 0 AND c.deleted_at IS NULL)
       ORDER BY n.order_key LIMIT 1`,
    )
    .get(shotId) as { id: string } | undefined;
  if (next === undefined) return;
  tx.sqlite.prepare('UPDATE shot SET stale_chain_at = ? WHERE id = ?').run(now, next.id);
  events.emit([{ type: 'shot.upserted', entityId: next.id, data: { stale_chain_at: now } }], emitCtx);
}

interface Row {
  card_id: string;
  status: string;
  approved_at: number | null;
  shot_id: string | null;
  shot_status: string | null;
  kind: string;
  was_selected: string | null;
  look_locked_at: number | null;
}

export const command = defineCommand({
  type: 'take.select',
  payload: TakeSelectPayloadSchema,
  result: TakeSelectResultSchema,
  stream: 'project',
  handle(ctx, { takeId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite
        .prepare(
          'SELECT t.card_id, t.status, t.approved_at, c.shot_id, s.status AS shot_status, c.kind, c.selected_take_id AS was_selected, l.locked_at AS look_locked_at FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN shot s ON s.id = c.shot_id LEFT JOIN look l ON l.id = c.look_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL',
        )
        .get(takeId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
      if (row.status !== 'ready') throw kineError('invalid_request', `take ${takeId} is ${row.status}; only a ready take can be selected`, { at: ctx.now });
      if (row.look_locked_at !== null) throw kineError('locked', 'The look is locked. Use look.lock to choose its sheet.', { at: ctx.now });
      const keyframe = row.kind !== 'shot_video'; // a keyframe card's takes never touch the shot's approval
      if (!keyframe && row.shot_status === 'approved' && row.approved_at === null) throw kineError('locked', 'Unapprove the shot first', { at: ctx.now });
      tx.sqlite.prepare('UPDATE card SET current_take_id = ?, selected_take_id = ? WHERE id = ?').run(takeId, takeId, row.card_id);
      open.events.emit(
        [{ type: 'card.upserted' as const, entityId: row.card_id, data: { current_take_id: takeId, selected_take_id: takeId } }],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      if (!keyframe && row.shot_id !== null && row.was_selected !== null && row.was_selected !== takeId) {
        markNextChainedStale(tx, open.events, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }, row.shot_id, ctx.now);
      }
      return { cardId: row.card_id, takeId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
