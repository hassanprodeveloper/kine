import { SkillSourcesPayloadSchema, SkillSourcesResultSchema } from '@kine/schema';
import { effectiveRelevance, listIndex } from '../skills/index/index';
import { defineQuery } from './define';

/** `skill.sources`: the From Claude Code rows from the index; never scans. `added` / `updateAvailable` come with FB4-T05. */
export const query = defineQuery({
  type: 'skill.sources',
  payload: SkillSourcesPayloadSchema,
  result: SkillSourcesResultSchema,
  stream: 'app',
  handle(ctx) {
    return {
      skills: listIndex(ctx.engine.get('appDb')).map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description,
        plugin: r.pluginName,
        relevance: effectiveRelevance(r),
        reason: r.reason,
        override: r.override,
        added: false,
        updateAvailable: false,
      })),
      sources: ctx.engine.get('skillIndex').sources(),
    };
  },
});
