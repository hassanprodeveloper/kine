// take.select (DL-99 (5), plan 7.4): Accept a newer take or Restore an older one. A `ready` take of the card becomes
// both `current_take_id` and `selected_take_id`. Nothing is deleted. An approved shot stays approved only when the
// chosen take is the approved one; otherwise refused `locked`. A sheet take of a locked look goes through `look.lock`.
import { TakeSelectPayloadSchema, TakeSelectResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface Row {
  card_id: string;
  status: string;
  approved_at: number | null;
  shot_id: string | null;
  shot_status: string | null;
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
          'SELECT t.card_id, t.status, t.approved_at, c.shot_id, s.status AS shot_status, l.locked_at AS look_locked_at FROM take t JOIN card c ON c.id = t.card_id LEFT JOIN shot s ON s.id = c.shot_id LEFT JOIN look l ON l.id = c.look_id WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL',
        )
        .get(takeId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
      if (row.status !== 'ready') throw kineError('invalid_request', `take ${takeId} is ${row.status}; only a ready take can be selected`, { at: ctx.now });
      if (row.look_locked_at !== null) throw kineError('locked', 'The look is locked. Use look.lock to choose its sheet.', { at: ctx.now });
      if (row.shot_status === 'approved' && row.approved_at === null) throw kineError('locked', 'Unapprove the shot first', { at: ctx.now });
      tx.sqlite.prepare('UPDATE card SET current_take_id = ?, selected_take_id = ? WHERE id = ?').run(takeId, takeId, row.card_id);
      open.events.emit(
        [{ type: 'card.upserted' as const, entityId: row.card_id, data: { current_take_id: takeId, selected_take_id: takeId } }],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      return { cardId: row.card_id, takeId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
