// studio.favorite {takeId, favorite} (16 §8, H12): sets `take.favorite`; idempotent.
import { StudioFavoritePayloadSchema, StudioFavoriteResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'studio.favorite',
  payload: StudioFavoritePayloadSchema,
  result: StudioFavoriteResultSchema,
  stream: 'project',
  handle(ctx, { takeId, favorite }) {
    const open = openUnlockedProject(ctx);
    open.tx((tx) => {
      const r = tx.sqlite.prepare('UPDATE take SET favorite = ? WHERE id = ? AND deleted_at IS NULL').run(favorite ? 1 : 0, takeId);
      if (r.changes === 0) throw kineError('invalid_request', `unknown take ${takeId}`, { at: ctx.now });
    });
    return {};
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
