// look.lock (03 §3, 04 §7, W14, Q-2-26, Q-2-27, Q-2-54): lock a ready sheet take (also selects it) or unlock a look no shot or approved scene uses.
// The commit emits `look.upserted {locked_sheet_asset_id, locked_at}` (2.14's trigger listens to it, Q-2-55) and
// `card.upserted {selected_take_id}`. Identity registration (character looks only) starts after the commit.
import { LookLockPayloadSchema, LookLockResultSchema, type KineError } from '@kine/schema';
import { canLock, canUnlock, lockedUseMessage, type LockTake } from '../../domain/lock';
import { lookUse } from '../../domain/subjects';
import { invalidateForLook } from '../../stages/invalidate';
import { KineErrorException, kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

interface LookRow {
  locked: string | null;
  kind: string;
}

interface TakeRow {
  status: string;
  asset: string | null;
  deleted: number | null;
  cardId: string;
  cardKind: string;
  cardLookId: string | null;
}

export const command = defineCommand({
  type: 'look.lock',
  payload: LookLockPayloadSchema,
  result: LookLockResultSchema,
  stream: 'project',
  handle(ctx, payload) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const { lookId } = payload;
    const check = (v: { ok: true } | { ok: false; error: KineError }): void => {
      if (!v.ok) throw new KineErrorException({ ...v.error, at: ctx.now });
    };
    const result = open.tx((tx) => {
      const look = tx.sqlite
        .prepare('SELECT l.locked_sheet_asset_id AS locked, s.kind AS kind FROM look l JOIN subject s ON s.id = l.subject_id WHERE l.id = ? AND s.deleted_at IS NULL')
        .get(lookId) as LookRow | undefined;
      if (look === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at: ctx.now });
      if (payload.action === 'unlock') {
        if (look.locked === null) return { locked: false, register: false };
        check(canUnlock(lookUse(tx, lookId)));
        tx.sqlite.prepare('UPDATE look SET locked_sheet_asset_id = NULL, locked_at = NULL WHERE id = ?').run(lookId);
        open.events.emit([{ type: 'look.upserted', entityId: lookId, data: { locked_sheet_asset_id: null, locked_at: null } }], emitCtx);
        if (ctx.projectId !== undefined) invalidateForLook(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, lookId);
        return { locked: false, register: false };
      }
      const row = tx.sqlite
        .prepare(
          `SELECT t.status AS status, t.output_asset_id AS asset, t.deleted_at AS deleted, c.id AS cardId, c.kind AS cardKind, c.look_id AS cardLookId
           FROM take t JOIN card c ON c.id = t.card_id WHERE t.id = ?`,
        )
        .get(payload.takeId) as TakeRow | undefined;
      const take: LockTake | undefined =
        row === undefined ? undefined : { status: row.status, outputAssetId: row.asset, cardLookId: row.cardLookId, deleted: row.deleted !== null };
      if (row !== undefined && row.cardKind !== 'sheet') throw kineError('invalid_request', 'Only a main sheet version can be used for the look', { at: ctx.now });
      const replacing = look.locked !== null;
      // A replace checks the take like a first lock, then needs `confirm` (DL-98 (4)); the shots using the look are listed.
      check(canLock({ id: lookId, locked: false }, take));
      const affectedShotIds = replacing
        ? (tx.sqlite.prepare('SELECT DISTINCT shot_id AS id FROM shot_look WHERE look_id = ? ORDER BY shot_id').all(lookId) as { id: string }[]).map((x) => x.id)
        : [];
      if (replacing && payload.confirm !== true) {
        const use = lookUse(tx, lookId);
        const used = use.shots > 0 || use.scenes > 0;
        throw kineError(
          'locked',
          used ? `The look is locked and used by ${lockedUseMessage(use)}. Confirm to replace its sheet.` : 'The look is already locked. Confirm to replace its sheet.',
          { at: ctx.now },
        );
      }
      // `canLock` refuses a missing take or one without an output asset; this narrows the types for the compiler.
      if (row === undefined || row.asset === null) throw kineError('invalid_request', `take ${payload.takeId} has no sheet`, { at: ctx.now });
      const { asset, cardId } = row;
      tx.sqlite.prepare('UPDATE look SET locked_sheet_asset_id = ?, locked_at = ? WHERE id = ?').run(asset, ctx.now, lookId);
      tx.sqlite.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(payload.takeId, cardId);
      open.events.emit(
        [
          { type: 'look.upserted', entityId: lookId, data: { locked_sheet_asset_id: asset, locked_at: ctx.now } },
          { type: 'card.upserted', entityId: cardId, data: { selected_take_id: payload.takeId } },
        ],
        emitCtx,
      );
      if (replacing && ctx.projectId !== undefined) invalidateForLook(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, emitCtx) }, lookId);
      return { locked: true, affectedShotIds: replacing ? affectedShotIds : undefined, register: payload.registerIdentity === true && look.kind === 'character' };
    });
    if (result.register) {
      const registration = ctx.engine.get('identityRegistration');
      try {
        registration.start(open.id, lookId);
      } catch (e) {
        // The lock is committed; a registration that cannot start is retried with `look.registerIdentity`, never by undoing the lock.
        registration.noteError('look.lock registration start', e);
      }
    }
    return { lookId, locked: result.locked, ...(result.affectedShotIds !== undefined ? { affectedShotIds: result.affectedShotIds } : {}) };
  },
});

export const meta = { riskClass: 'lock', requiresApproval: true, reversible: true, spend: 'none' } as const;
