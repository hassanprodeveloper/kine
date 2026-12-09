// brain.reset (DL-135, spec 18 §4.4): marks the film's live session `reset`; the next session step rebuilds with
// reason `context reset`. Refused while a film step runs (same rule as film.setBrain).
import { BrainResetPayloadSchema, BrainResetResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { resetSession } from '../../llm/brain/session';
import { discoverSteps } from '../../llm/steps/registry';
import { defineCommand } from '../define';
import { openUnlockedProject } from '../script/paste';

export const command = defineCommand({
  type: 'brain.reset',
  payload: BrainResetPayloadSchema,
  result: BrainResetResultSchema,
  stream: 'project',
  handle(ctx) {
    const open = openUnlockedProject(ctx);
    const emitCtx = { ...(ctx.commandId !== undefined ? { commandId: ctx.commandId } : {}), clientId: ctx.client.id };
    const filmSteps = discoverSteps().list().filter((s) => s.scope === 'film').map((s) => s.id);
    return open.tx((tx) => {
      const running = tx.sqlite.prepare("SELECT step FROM llm_run WHERE status = 'running'").all() as { step: string }[];
      if (running.some((r) => filmSteps.includes(r.step))) {
        throw kineError('invalid_request', 'film_busy: a step of this film is running; reset the context when it finishes', { at: ctx.now });
      }
      if (!resetSession(tx, open, ctx.now)) return { state: 'none' as const };
      const row = tx.sqlite.prepare('SELECT id FROM project').get() as { id: string };
      open.events.emit([{ type: 'brain.updated', entityId: row.id, data: { projectId: row.id, state: 'reset', estTokens: 0, turns: 0 } }], emitCtx);
      return { state: 'reset' as const };
    });
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
