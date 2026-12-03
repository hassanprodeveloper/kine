import { expect, it } from 'vitest';
import { downstreamStages } from './graph';

it('scene:scene reaches bible, plan and shot; bible reaches plan and shot', () => {
  const names = (l: { stage: string }[]) => l.map((s) => s.stage).sort();
  expect(names(downstreamStages({ subjectType: 'scene', stage: 'scene' }))).toEqual(['bible', 'plan', 'shot']);
  expect(names(downstreamStages({ subjectType: 'scene', stage: 'bible' }))).toEqual(['plan', 'shot']);
  expect(names(downstreamStages({ subjectType: 'project', stage: 'script' }))).toEqual(['bible', 'plan', 'scene', 'scenes', 'shot']);
});
