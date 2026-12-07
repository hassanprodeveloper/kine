import { SkillSourcesPayloadSchema, SkillSourcesResultSchema } from '@kine/schema';
import { skillState } from '../skills/service';
import { effectiveRelevance, listIndex } from '../skills/index/index';
import { defineQuery } from './define';

/** `skill.sources`: the From Claude Code rows from the index; never scans. `added` = a `skills.imported` entry came from this path; `updateAvailable` = its hash differs from the row's. */
export const query = defineQuery({
  type: 'skill.sources',
  payload: SkillSourcesPayloadSchema,
  result: SkillSourcesResultSchema,
  stream: 'app',
  handle(ctx) {
    const imported = Object.values(skillState(ctx).imported ?? {});
    return {
      skills: listIndex(ctx.engine.get('appDb')).map((r) => {
        const hit = imported.find((i) => i.from === r.path);
        return {
        id: r.id,
        name: r.name,
        description: r.description,
        plugin: r.pluginName,
        relevance: effectiveRelevance(r),
        reason: r.reason,
        override: r.override,
        added: hit !== undefined,
        updateAvailable: hit !== undefined && hit.sha256 !== r.sha256,
        };
      }),
      sources: ctx.engine.get('skillIndex').sources(),
    };
  },
});
