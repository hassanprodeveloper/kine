// credits.upsert (V12-T06, 03 §3 `credits`): inserts or updates one stored ledger entry. No event.
import { ulid } from 'ulid';
import { CreditsUpsertPayloadSchema, CreditsUpsertResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'credits.upsert',
  payload: CreditsUpsertPayloadSchema,
  result: CreditsUpsertResultSchema,
  stream: 'project',
  handle(ctx, { entry: e }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      if (e.assetId !== null && tx.sqlite.prepare('SELECT 1 FROM asset WHERE id = ?').get(e.assetId) === undefined) {
        throw kineError('invalid_request', `unknown asset ${e.assetId}`, { at: ctx.now });
      }
      const vals = [e.kind, e.name, e.source, e.licence, e.ownership, e.assetId, e.modelId, e.cleared ? 1 : 0, e.note];
      if (e.id === undefined) {
        const id = ulid(ctx.now);
        tx.sqlite
          .prepare('INSERT INTO credit_entry (kind, name, source, licence, ownership, asset_id, model_id, cleared, note, id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
          .run(...vals, id, ctx.now, ctx.now);
        return { id };
      }
      const r = tx.sqlite
        .prepare('UPDATE credit_entry SET kind=?, name=?, source=?, licence=?, ownership=?, asset_id=?, model_id=?, cleared=?, note=?, updated_at=? WHERE id=?')
        .run(...vals, ctx.now, e.id);
      if (r.changes === 0) throw kineError('invalid_request', `unknown credit entry ${e.id}`, { at: ctx.now });
      return { id: e.id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
