// scene.update (03 §3, 04 §7): edits slugline / summary / estimated duration. An approved scene is `locked` (W19); before that, once its shots node exists
// only slugline and summary may change; `folder_name` is never touched. Blank text becomes NULL = missing (02).
import { SceneUpdatePayloadSchema, SceneUpdateResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { recordInverse } from '../../history/stack';
import { invalidateForScene } from '../../stages/invalidate';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

const blankToNull = (s: string | null): string | null => (s === null || s.trim() === '' ? null : s);

export const command = defineCommand({
  type: 'scene.update',
  payload: SceneUpdatePayloadSchema,
  result: SceneUpdateResultSchema,
  stream: 'project',
  handle(ctx, input) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT shots_node_id AS s, approved_at AS a FROM scene WHERE id = ?').get(input.id) as { s: string | null; a: number | null } | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown scene ${input.id}`, { at: ctx.now });
      if (row.a !== null) throw kineError('locked', 'the scene is approved and cannot be edited', { at: ctx.now });
      if (row.s !== null && input.estDurationSec !== undefined) {
        throw kineError('locked', 'the scene has a shots node: only the slugline and summary can change', { at: ctx.now });
      }
      const patch: Record<string, string | number | null> = {};
      if (input.slugline !== undefined) patch['slugline'] = blankToNull(input.slugline);
      if (input.summary !== undefined) patch['summary'] = blankToNull(input.summary);
      if (input.estDurationSec !== undefined) patch['est_duration_sec'] = input.estDurationSec;
      const cols = Object.keys(patch);
      if (cols.length > 0) {
        const old = tx.sqlite.prepare('SELECT slugline, summary, est_duration_sec FROM scene WHERE id = ?').get(input.id) as Record<string, string | number | null>;
        const back: Record<string, string | number | null> = {};
        for (const c of cols) back[c === 'est_duration_sec' ? 'estDurationSec' : c] = old[c]!;
        const fwd: Record<string, string | number | null> = {};
        for (const c of cols) fwd[c === 'est_duration_sec' ? 'estDurationSec' : c] = patch[c]!;
        recordInverse(open, 'scene.update', { type: 'scene.update', payload: { id: input.id, ...back } }, { type: 'scene.update', payload: { id: input.id, ...fwd } });
        tx.sqlite.prepare(`UPDATE scene SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`).run(...Object.values(patch), input.id);
        open.events.emit([{ type: 'scene.upserted', entityId: input.id, data: patch }], {
          ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
          clientId: ctx.client.id,
        });
      }
      if (cols.length > 0 && ctx.projectId !== undefined) invalidateForScene(tx.orm, { projectId: ctx.projectId, now: ctx.now, emit: (i) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) }, input.id);
      return { id: input.id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
