// style.lock (V3-T03, DL-111): approves one finished image plus the six axis texts as the film's style. Versioned; no unlock (Q-V3-5).
// A relock with a change marks the shot stages `needs_review` (never on the first lock); nothing regenerates. `style_json` (DL-15) is untouched.
import { StyleLockPayloadSchema, StyleLockResultSchema, parseStyleLockJson, type StyleLock } from '@kine/schema';
import { kineError } from '../../errors';
import { invalidateForStyle } from '../../stages/invalidate';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'style.lock',
  payload: StyleLockPayloadSchema,
  result: StyleLockResultSchema,
  stream: 'project',
  handle(ctx, { imageAssetId, axes }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const asset = tx.sqlite.prepare('SELECT kind, state FROM asset WHERE id = ?').get(imageAssetId) as { kind: string; state: string } | undefined;
      if (asset === undefined || asset.kind !== 'image' || asset.state !== 'ready') throw kineError('invalid_request', 'Choose a finished image for the style lock.', { at: ctx.now });
      const row = tx.sqlite.prepare('SELECT id, style_lock_json AS l FROM project').get() as { id: string; l: string | null };
      const prior = parseStyleLockJson(row.l);
      if (prior !== null && prior.imageAssetId === imageAssetId && JSON.stringify(prior.axes) === JSON.stringify(axes)) return { version: prior.version, invalidatedCount: 0 };
      const styleLock: StyleLock = { version: (prior?.version ?? 0) + 1, imageAssetId, axes, lockedAt: ctx.now };
      tx.sqlite.prepare('UPDATE project SET style_lock_json = ?, updated_at = ?').run(JSON.stringify(styleLock), ctx.now);
      open.events.emit([{ type: 'project.updated', entityId: row.id, data: { styleLock } }], emitCtx);
      const env = { projectId: row.id, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, emitCtx) };
      const invalidatedCount = prior === null ? 0 : invalidateForStyle(tx.orm, env);
      return { version: styleLock.version, invalidatedCount };
    });
  },
});

export const meta = { riskClass: 'lock', requiresApproval: true, reversible: true, spend: 'none' } as const;
