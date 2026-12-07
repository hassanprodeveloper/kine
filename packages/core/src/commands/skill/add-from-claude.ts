import { SkillAddFromClaudePayloadSchema, SkillAddFromClaudeResultSchema } from '@kine/schema';
import { counts } from '../../skills/index/index';
import { addFromClaude } from '../../skills/import/claude-import';
import { saveSkillState, skillRoots, skillState } from '../../skills/service';
import { defineCommand } from '../define';

/** `skill.addFromClaude {ids}`: copies each indexed Claude Code skill into the store (11 §4 checks); one state save, then `skill.index.updated`. */
export const command = defineCommand({
  type: 'skill.addFromClaude',
  payload: SkillAddFromClaudePayloadSchema,
  result: SkillAddFromClaudeResultSchema,
  stream: 'app',
  async handle(ctx, { ids }) {
    const db = ctx.engine.get('appDb');
    const r = await addFromClaude({ db, roots: skillRoots(ctx), state: skillState(ctx), now: new Date(ctx.now).toISOString() }, ids);
    if (r.added.length > 0) {
      saveSkillState(ctx, r.state);
      const events = ctx.engine.get('appEvents');
      events.transaction(
        (fn) => db.sqlite.transaction(fn)(),
        () => void events.emit([{ type: 'skill.index.updated', entityId: 'skills', data: { scanning: false, counts: counts(db) } }]),
      );
    }
    return { added: r.added, refused: r.refused };
  },
});

export const meta = { riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' } as const;
