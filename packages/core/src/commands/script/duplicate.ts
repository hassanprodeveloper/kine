// script.duplicate (DL-69): "Duplicate as new version" on an approved Script node. Copies the approved text into
// script version n+1 (unapproved, `edited`, current) and unlocks the script. The approved version, its scenes and
// everything generated from them stay as they are; approving n+1 later makes its own Scenes node (`scenes:<id>`).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ScriptDuplicatePayloadSchema, ScriptDuplicateResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { kineError } from '../../errors';
import { resolveInside } from '../../storage/paths';
import { writeTextAtomic } from '../../storage/atomic';
import { defineCommand } from '../define';
import { openUnlockedProject } from './paste';

export const command = defineCommand({
  type: 'script.duplicate',
  payload: ScriptDuplicatePayloadSchema,
  result: ScriptDuplicateResultSchema,
  stream: 'project',
  handle(ctx, { versionId }) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    return open.tx((tx) => {
      const src = tx.sqlite.prepare('SELECT rel_path, approved_at FROM script_version WHERE id = ?').get(versionId) as
        | { rel_path: string; approved_at: number | null }
        | undefined;
      if (src === undefined) throw kineError('invalid_request', `unknown script version ${versionId}`, { at: ctx.now });
      if (src.approved_at === null) throw kineError('invalid_request', 'only an approved script version can be duplicated', { at: ctx.now });
      const text = readFileSync(resolveInside(open.root, src.rel_path), 'utf8');
      const max = tx.sqlite.prepare('SELECT COALESCE(MAX(version), 0) AS m FROM script_version').get() as { m: number };
      const version = max.m + 1;
      const relPath = `script/v${String(version).padStart(3, '0')}.md`;
      writeTextAtomic(open.root, relPath, text);
      const id = ulid(ctx.now);
      const sha256 = createHash('sha256').update(text, 'utf8').digest('hex');
      tx.sqlite
        .prepare('INSERT INTO script_version (id, version, source, rel_path, sha256, created_at) VALUES (?,?,?,?,?,?)')
        .run(id, version, 'edited', relPath, sha256, ctx.now);
      tx.sqlite.prepare('UPDATE project SET script_locked_version_id = NULL, script_current_version_id = ?, updated_at = ?').run(id, ctx.now);
      const script = tx.sqlite.prepare("SELECT id FROM node WHERE idem_key = 'script'").get() as { id: string } | undefined;
      if (script !== undefined) {
        tx.sqlite.prepare("UPDATE node SET approval = 'none', updated_at = ? WHERE id = ?").run(ctx.now, script.id);
        open.events.emit([{ type: 'node.upserted', entityId: script.id, data: { approval: 'none', updated_at: ctx.now } }], emitCtx);
      }
      open.events.emit([{ type: 'script.version.added', entityId: id, data: { id, version, approved_at: null } }], emitCtx);
      return { versionId: id };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
