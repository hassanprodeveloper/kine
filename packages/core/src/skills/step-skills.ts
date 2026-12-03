// The skills one step run gets (11 §5): the saved selection for (target, step), resolved against the skill list.
import type { OpenProject } from '../project/service';
import { resolveSkills, type ResolvedSkill } from './resolve';
import { HOME_STEP, readProjectSelection } from './selection';
import type { SkillRow } from './store';

export function stepSkills(
  project: OpenProject,
  targetId: string,
  stepId: string,
  src: { homeSelection(): string[]; rows(): SkillRow[] },
): ResolvedSkill[] {
  const names = stepId === HOME_STEP ? src.homeSelection() : readProjectSelection(project.db, targetId, stepId);
  return names.length === 0 ? [] : resolveSkills(src.rows(), names);
}
