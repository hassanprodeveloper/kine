import { SkillListPayloadSchema, SkillListResultSchema } from '@kine/schema';
import { listSkills } from '../skills/store';
import { skillRoots, skillState } from '../skills/service';
import { defineQuery } from './define';

export const query = defineQuery({
  type: 'skill.list',
  payload: SkillListPayloadSchema,
  result: SkillListResultSchema,
  stream: 'app',
  handle: (ctx) => listSkills(skillRoots(ctx), skillState(ctx)),
});
