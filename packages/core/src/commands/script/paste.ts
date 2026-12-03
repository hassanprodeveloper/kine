// script.paste (03 §3, 04 §7): each save is a new immutable `script_version` with its `script/v{NNN}.md` (10 §3).
// The file is written atomically (10 §4) inside the transaction, so a failed write leaves no row behind.
import { createHash } from 'node:crypto';
import { ScriptPastePayloadSchema, ScriptSaveResultSchema } from '@kine/schema';
import { ulid } from 'ulid';
import { kineError } from '../../errors';
import { invalidateForScript } from '../../stages/invalidate';
import { moveStage } from '../../stages/repo';
import type { OpenProject } from '../../project/service';
import { writeTextAtomic } from '../../storage/atomic';
import { defineCommand, type HandlerCtx } from '../define';

export type ScriptSource = 'pasted' | 'edited' | 'generated';

/** The open, writable, not-yet-approved project, or the error the 04 §7 table prescribes. */
export function openUnlockedProject(ctx: HandlerCtx): OpenProject {
  const open = ctx.projectId === undefined ? undefined : ctx.engine.get('projects').current(ctx.projectId);
  if (open === undefined) throw kineError('invalid_request', 'No film is open', { at: ctx.now });
  if (open.readOnly) throw kineError('locked', 'This film is read-only', { at: ctx.now });
  return open;
}

export function saveScriptVersion(ctx: HandlerCtx, text: string, source: ScriptSource): { versionId: string; version: number } {
  const open = openUnlockedProject(ctx);
  return open.tx((tx) => {
    const locked = tx.sqlite.prepare('SELECT script_locked_version_id AS v FROM project').get() as { v: string | null } | undefined;
    if (locked?.v != null) throw kineError('locked', 'the script is approved and locked', { at: ctx.now });
    const max = tx.sqlite.prepare('SELECT COALESCE(MAX(version), 0) AS m FROM script_version').get() as { m: number };
    const version = max.m + 1;
    const relPath = `script/v${String(version).padStart(3, '0')}.md`;
    writeTextAtomic(open.root, relPath, text);
    const id = ulid(ctx.now);
    const sha256 = createHash('sha256').update(text, 'utf8').digest('hex');
    tx.sqlite
      .prepare('INSERT INTO script_version (id, version, source, rel_path, sha256, created_at) VALUES (?,?,?,?,?,?)')
      .run(id, version, source, relPath, sha256, ctx.now);
    tx.sqlite.prepare('UPDATE project SET script_current_version_id = ?').run(id);
    open.events.emit([{ type: 'script.version.added', entityId: id, data: { id, version, approved_at: null } }], {
      ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
      clientId: ctx.client.id,
    });
    if (ctx.projectId !== undefined) {
      const env = { projectId: ctx.projectId, now: ctx.now, emit: (i: Parameters<typeof open.events.emit>[0]) => open.events.emit(i, { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id }) };
      invalidateForScript(tx.orm, env);
      moveStage(tx.orm, env, { subjectType: 'project', subjectId: ctx.projectId, stage: 'script', status: 'draft', eventReason: 'user' });
    }
    return { versionId: id, version };
  });
}

export const command = defineCommand({
  type: 'script.paste',
  payload: ScriptPastePayloadSchema,
  result: ScriptSaveResultSchema,
  stream: 'project',
  handle: (ctx, { text }) => saveScriptVersion(ctx, text, 'pasted'),
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
