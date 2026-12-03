import { describe, expect, it } from 'vitest';
import type { SkillRowData } from './SkillList';
import { compactLabel, enabledSkills, nextIndex, pickerLabel, selectedNames, selectPayload, toggleName } from './useSkillSelection';

const row = (name: string, addedAt: string, enabled = true): SkillRowData => ({ name, description: 'd', instructions: '', builtIn: false, enabled, addedAt });
const ROWS = [row('old', '2026-01-01'), row('off', '2026-02-01', false), row('new', '2026-03-01'), row('mid', '2026-02-15')];

describe('SK1/SK3 picker state', () => {
  it('lists enabled skills only, newest first', () => {
    expect(enabledSkills(ROWS).map((r) => r.name)).toEqual(['new', 'mid', 'old']);
  });
  it('the count is of enabled selected names; unknown and disabled names drop', () => {
    expect(selectedNames(ROWS, ['old', 'off', 'gone', 'new'])).toEqual(['new', 'old']);
  });
  it('toggle adds or removes, result in list order', () => {
    expect(toggleName(ROWS, ['old'], 'new')).toEqual(['new', 'old']);
    expect(toggleName(ROWS, ['new', 'old'], 'new')).toEqual(['old']);
  });
  it('labels', () => {
    expect(pickerLabel('Scenes skill', 2)).toBe('Scenes skill · 2');
    expect(pickerLabel('Skills', 0)).toBe('Skills · 0');
    expect(compactLabel(2)).toBe('2 skills');
    expect(compactLabel(0)).toBe('');
  });
  it('arrow keys move and wrap', () => {
    expect(nextIndex('ArrowDown', -1, 3)).toBe(0);
    expect(nextIndex('ArrowDown', 2, 3)).toBe(0);
    expect(nextIndex('ArrowUp', 0, 3)).toBe(2);
    expect(nextIndex('ArrowDown', 0, 0)).toBe(-1);
  });
});

describe('H8 Home refine skills', () => {
  it('the toggle sends one skill.select with no projectId for studio.refinePrompt', () => {
    const p = selectPayload({ stepId: 'studio.refinePrompt' }, ['a']);
    expect(p).toEqual({ stepId: 'studio.refinePrompt', names: ['a'] });
    expect('projectId' in p).toBe(false);
  });
});
