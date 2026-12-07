// Stage dependency map (V2-T03, DL-109, spec 04 §"Stage ledger and invalidation"). Each edge says: when `from` changes, `to` may be out of date.
// Scope narrows downward: a project stage reaches every scene and shot of the project; a scene stage reaches only that scene's shots.
import type { StageSubjectType } from '@kine/schema';

export interface StageRef {
  subjectType: StageSubjectType;
  stage: string;
}

export const STAGE_EDGES: ReadonlyArray<readonly [StageRef, StageRef]> = [
  [{ subjectType: 'project', stage: 'script' }, { subjectType: 'project', stage: 'scenes' }],
  [{ subjectType: 'project', stage: 'scenes' }, { subjectType: 'scene', stage: 'scene' }],
  [{ subjectType: 'scene', stage: 'scene' }, { subjectType: 'shot', stage: 'shot' }],
  // V6 (DL-112): the scene bible and the director plan sit between the scene and its shots.
  [{ subjectType: 'scene', stage: 'scene' }, { subjectType: 'scene', stage: 'bible' }],
  [{ subjectType: 'scene', stage: 'bible' }, { subjectType: 'scene', stage: 'plan' }],
  [{ subjectType: 'scene', stage: 'plan' }, { subjectType: 'shot', stage: 'shot' }],
];

/** Stages whose results follow the director's plan; the scene plan (V6-T04). A video-type switch marks them `needs_review`. */
export const DIRECTOR_PLAN_STAGES: StageRef[] = [
  { subjectType: 'scene', stage: 'plan' },
  { subjectType: 'project', stage: 'treatment' },
];

const same = (a: StageRef, b: StageRef): boolean => a.subjectType === b.subjectType && a.stage === b.stage;

/** Every stage reachable from `from` (excluding itself), breadth first. */
export function downstreamStages(from: StageRef): StageRef[] {
  const out: StageRef[] = [];
  const queue: StageRef[] = [from];
  while (queue.length > 0) {
    const cur = queue.shift() as StageRef;
    for (const [a, b] of STAGE_EDGES) {
      if (same(a, cur) && !out.some((o) => same(o, b))) {
        out.push(b);
        queue.push(b);
      }
    }
  }
  return out;
}
