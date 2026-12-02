// look.delete (DL-80): in one transaction deletes the look's identity rows and the look, and soft-deletes its `sheet` card.
// Refused `locked` while a shot or an approved scene uses the look, `invalid_request` for the `default` look and a subject's last look.
// Sheet files stay on disk (10 §1).
import { LookDeletePayloadSchema, LookDeleteResultSchema } from '@kine/schema';
import { lookUse } from '../../domain/subjects';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'look.delete',
  payload: LookDeletePayloadSchema,
  result: LookDeleteResultSchema,
  stream: 'project',
  handle(ctx, { lookId }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const look = tx.sqlite.prepare('SELECT subject_id, slug FROM look WHERE id = ?').get(lookId) as { subject_id: string; slug: string } | undefined;
      if (look === undefined) throw kineError('invalid_request', `unknown look ${lookId}`, { at: ctx.now });
      if (look.slug === 'default') throw kineError('invalid_request', 'the default look cannot be removed', { at: ctx.now });
      const count = (tx.sqlite.prepare('SELECT COUNT(*) AS c FROM look WHERE subject_id = ?').get(look.subject_id) as { c: number }).c;
      if (count <= 1) throw kineError('invalid_request', "a subject's last look cannot be removed", { at: ctx.now });
      const used = lookUse(tx, lookId);
      if (used.shots > 0) throw kineError('locked', `Used by ${used.shots} ${used.shots === 1 ? 'shot' : 'shots'}`, { at: ctx.now });
      if (used.scenes > 0) throw kineError('locked', `Used by ${used.scenes} approved ${used.scenes === 1 ? 'scene' : 'scenes'}`, { at: ctx.now });
      const cards = tx.sqlite.prepare("SELECT id FROM card WHERE look_id = ? AND kind = 'sheet' AND deleted_at IS NULL").all(lookId) as { id: string }[];
      tx.sqlite.prepare('DELETE FROM identity WHERE look_id = ?').run(lookId);
      // Unapproved scenes may still point at the look; the link stays, the frozen look goes (scenes only freeze it on approval, A-6).
      tx.sqlite.prepare('UPDATE scene_subject SET look_id = NULL WHERE look_id = ?').run(lookId);
      tx.sqlite.prepare('UPDATE card SET deleted_at = ? WHERE look_id = ? AND deleted_at IS NULL').run(ctx.now, lookId);
      tx.sqlite.prepare('DELETE FROM look WHERE id = ?').run(lookId);
      open.events.emit(
        [
          { type: 'look.removed' as const, entityId: lookId, data: { id: lookId, subjectId: look.subject_id } },
          ...cards.map((c) => ({ type: 'card.upserted' as const, entityId: c.id, data: {} })),
        ],
        { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id },
      );
      return { lookId };
    });
  },
});
