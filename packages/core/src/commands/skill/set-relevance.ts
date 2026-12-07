import { SkillSetRelevancePayloadSchema, SkillSetRelevanceResultSchema } from '@kine/schema';
import { kineError } from '../../errors';
import { counts, setOverride } from '../../skills/index/index';
import { defineCommand } from '../define';

/** `skill.setRelevance {id, override}`: the user's Show/Hide, kept across scans; one app-db transaction with the event. */
export const command = defineCommand({
  type: 'skill.setRelevance',
  payload: SkillSetRelevancePayloadSchema,
  result: SkillSetRelevanceResultSchema,
  stream: 'app',
  async handle(ctx, { id, override }) {
    const { engine } = ctx;
    const db = engine.get('appDb');
    const events = engine.get('appEvents');
    events.transaction(
      (fn) => db.sqlite.transaction(fn)(),
      () => {
        if (!setOverride(db, id, override)) throw kineError('invalid_request', 'No skill with this id', { at: ctx.now });
        events.emit(
          [{ type: 'skill.index.updated', entityId: 'skills', data: { scanning: false, counts: counts(db) } }],
          ctx.commandId !== undefined ? { commandId: ctx.commandId } : {},
        );
      },
    );
    return { id };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
