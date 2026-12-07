// scene.create (03 §3, 02 scene): inserts one row with a fractional `order_key` between its neighbours; the folder
// name `S{NNN}_{slug}` is chosen here once and never changes afterwards (02, 10 §3). Blank fields stay NULL = missing.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SceneCreatePayloadSchema, SceneCreateResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { orderKeyBetween } from '../../domain/order-key';
import { sequenceOfPlace, syncSequences } from '../../domain/sequences';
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
      const keys = (tx.sqlite.prepare('SELECT id, order_key AS k, sequence_id FROM scene ORDER BY order_key, id').all() as { id: string; k: string; sequence_id: string }[]);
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
      // Numbers are never reused (10 §3): next = max(kv high-water, living rows, S<nn>_ folders on disk) + 1.
      const used = (tx.sqlite.prepare('SELECT folder_name AS f FROM scene').all() as { f: string }[]).map((r) => Number(/^S(\d+)_/.exec(r.f)?.[1] ?? 0));
      const mark = tx.sqlite.prepare("SELECT value_json AS v FROM kv WHERE key = 'scene.folderHighWater'").get() as { v: string } | undefined;
      const onDisk = existsSync(join(open.root, 'scenes')) ? readdirSync(join(open.root, 'scenes')).map((n) => Number(/^S(\d+)_/.exec(n)?.[1] ?? 0)) : [];
      const next = Math.max(0, Number(mark?.v ?? 0) || 0, ...used, ...onDisk) + 1;
      tx.sqlite.prepare("INSERT INTO kv (key, value_json) VALUES ('scene.folderHighWater', ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json").run(String(next));
      const slugline = blankToNull(input.slugline);
      const folder = sceneFolderName(next, { slugline, location: null });
      const summary = blankToNull(input.summary);
      const est = input.estDurationSec ?? null;
      const id = ulid(ctx.now);
      const sequenceId = sequenceOfPlace(keys, input.after);
      tx.sqlite
        .prepare('INSERT INTO scene (id, order_key, sequence_id, folder_name, slugline, summary, est_duration_sec, script_version_id) VALUES (?,?,?,?,?,?,?,?)')
        .run(id, orderKey, sequenceId, folder, slugline, summary, est, approvedScriptVersionId(tx.sqlite));
      open.events.emit(
        [{ type: 'scene.upserted', entityId: id, data: { order_key: orderKey, sequence_id: sequenceId, folder_name: folder, slugline, summary, location_subject_id: null, est_duration_sec: est } }],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      if (ctx.projectId !== undefined) {
        const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) };
        moveStage(tx.orm, env, { subjectType: 'scene', subjectId: id, stage: 'scene', status: 'draft', eventReason: 'user' });
        recomputeScenesStage(tx.orm, env, 'user');
      }
      const seqEvents = syncSequences(tx.sqlite);
      if (seqEvents.length > 0) open.events.emit(seqEvents, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id });
      return { id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
