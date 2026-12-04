// take.setEndState (DL-V8-T08): the user sets or clears the end state of a shot video take. Stored as `take.end_state_json`
// with source `user`; emits `take.upserted`. No job, attempt or take is created.
import { TakeSetEndStatePayloadSchema, TakeSetEndStateResultSchema, type TakeEndState } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { carryContinuityOn, invalidateForChain } from '../../stages/invalidate';

interface Row { card_kind: string; shot_id: string | null; kind: string | null }

export const command = defineCommand({
  type: 'take.setEndState',
  payload: TakeSetEndStatePayloadSchema,
  result: TakeSetEndStateResultSchema,
  stream: 'project',
  handle(ctx, { takeId, endState }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite
        .prepare(
          `SELECT c.kind AS card_kind, c.shot_id, a.kind FROM take t JOIN card c ON c.id = t.card_id
           LEFT JOIN asset a ON a.id = t.output_asset_id AND a.state = 'ready'
           WHERE t.id = ? AND t.deleted_at IS NULL AND c.deleted_at IS NULL`,
        )
        .get(takeId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
      if (row.card_kind !== 'shot_video' || row.shot_id === null) throw kineError('invalid_request', `not_shot_video: take ${takeId} is not a shot video take`, { at: ctx.now });
      if (row.kind !== 'video') throw kineError('invalid_request', `no_video: take ${takeId} has no finished video`, { at: ctx.now });
      const value: TakeEndState | null = endState === null ? null : { ...endState, source: 'user' };
      tx.sqlite.prepare('UPDATE take SET end_state_json = ? WHERE id = ?').run(value === null ? null : JSON.stringify(value), takeId);
      open.events.emit([{ type: 'take.upserted' as const, entityId: takeId, data: { end_state_json: value === null ? null : JSON.stringify(value) } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      const takeRow = tx.sqlite.prepare('SELECT approved_at FROM take WHERE id = ?').get(takeId) as { approved_at: number | null };
      if (takeRow.approved_at !== null && ctx.projectId !== undefined && carryContinuityOn(tx.sqlite)) {
        const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
        invalidateForChain(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, row.shot_id, { chain: false, continuity: true });
      }
      return { takeId };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
