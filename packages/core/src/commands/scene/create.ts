// scene.create (03 §3, 02 scene): inserts one row with a fractional `order_key` between its neighbours; the folder
// name `S{NNN}_{slug}` is chosen here once and never changes afterwards (02, 10 §3). Blank fields stay NULL = missing.
import { SceneCreatePayloadSchema, SceneCreateResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { orderKeyBetween } from '../../domain/order-key';
import { approvedScriptVersionId } from '../../domain/script-version';
import { kineError } from '../../errors';
import { sceneFolderName } from '../../llm/steps/script-extract';
import { moveStage, recomputeScenesStage } from '../../stages/repo';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

const blankToNull = (s: string | null | undefined): string | null => (s === undefined || s === null || s.trim() === '' ? null : s);

export const command = defineCommand({
  type: 'scene.create',
  payload: SceneCreatePayloadSchema,
  result: SceneCreateResultSchema,
  stream: 'project',
  handle(ctx, input) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const keys = (tx.sqlite.prepare('SELECT id, order_key AS k FROM scene ORDER BY order_key, id').all() as { id: string; k: string }[]);
      let lo: string | null;
      let hi: string | null;
      if (input.after === undefined) {
        lo = keys.at(-1)?.k ?? null;
        hi = null;
      } else if (input.after === null) {
        lo = null;
        hi = keys[0]?.k ?? null;
      } else {
        const at = keys.findIndex((k) => k.id === input.after);
        if (at < 0) throw kineError('invalid_request', `unknown scene ${input.after}`, { at: ctx.now });
        lo = keys[at]!.k;
        hi = keys[at + 1]?.k ?? null;
      }
      const orderKey = orderKeyBetween(lo, hi);
      // The next number after the highest one ever used by a living folder, so a deleted number is not reused.
      const used = (tx.sqlite.prepare('SELECT folder_name AS f FROM scene').all() as { f: string }[]).map((r) => Number(/^S(\d+)_/.exec(r.f)?.[1] ?? 0));
      const slugline = blankToNull(input.slugline);
      const folder = sceneFolderName(Math.max(0, ...used) + 1, { slugline, location: null });
      const summary = blankToNull(input.summary);
      const est = input.estDurationSec ?? null;
      const id = ulid(ctx.now);
      tx.sqlite
        .prepare('INSERT INTO scene (id, order_key, folder_name, slugline, summary, est_duration_sec, script_version_id) VALUES (?,?,?,?,?,?,?)')
        .run(id, orderKey, folder, slugline, summary, est, approvedScriptVersionId(tx.sqlite));
      open.events.emit(
        [{ type: 'scene.upserted', entityId: id, data: { order_key: orderKey, folder_name: folder, slugline, summary, location_subject_id: null, est_duration_sec: est } }],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      if (ctx.projectId !== undefined) {
        const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) };
        moveStage(tx.orm, env, { subjectType: 'scene', subjectId: id, stage: 'scene', status: 'draft', eventReason: 'user' });
        recomputeScenesStage(tx.orm, env, 'user');
      }
      return { id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
