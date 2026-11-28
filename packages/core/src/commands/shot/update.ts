// shot.update (03 §3): prompt (`shot.prompt_override`, Q-1-19) and duration; the minimal ShotSpec follows both.
import { ShotUpdatePayloadSchema, ShotUpdateResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';
import { checkDuration } from './create';

interface Row { model_id: string | null; spec_json: string }

export const command = defineCommand({
  type: 'shot.update',
  payload: ShotUpdatePayloadSchema,
  result: ShotUpdateResultSchema,
  stream: 'project',
  handle(ctx, { shotId, prompt, durationSec }) {
    const open = openUnlockedProject(ctx);
    return open.tx((tx) => {
      const row = tx.sqlite.prepare('SELECT model_id, spec_json FROM shot WHERE id = ?').get(shotId) as Row | undefined;
      if (row === undefined) throw kineError('invalid_request', `unknown shot ${shotId}`, { at: ctx.now });
      if (prompt === undefined && durationSec === undefined) return { shotId };
      if (durationSec !== undefined) checkDuration(ctx, row.model_id, durationSec);
      const spec = JSON.parse(row.spec_json) as Record<string, unknown>;
      const data: Record<string, unknown> = {};
      if (prompt !== undefined) {
        spec['subjectAction'] = prompt;
        data['prompt_override'] = prompt;
      }
      if (durationSec !== undefined) {
        spec['durationSec'] = durationSec;
        data['duration_sec'] = durationSec;
      }
      tx.sqlite
        .prepare('UPDATE shot SET prompt_override = COALESCE(?, prompt_override), duration_sec = COALESCE(?, duration_sec), spec_json = ? WHERE id = ?')
        .run(prompt ?? null, durationSec ?? null, JSON.stringify(spec), shotId);
      open.events.emit([{ type: 'shot.upserted', entityId: shotId, data: { ...data, spec } }], {
        ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}),
        clientId: ctx.client.id,
      });
      return { shotId };
    });
  },
});
