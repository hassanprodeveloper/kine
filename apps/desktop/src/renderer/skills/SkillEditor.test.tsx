import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DELETE_SKILL_TEXT, deleteSkillTitle } from './DeleteSkillDialog';
import { SkillEditor, validateDraft } from './SkillEditor';
import { visibleSkills, type SkillRowData } from './SkillList';

const skill = (name: string, builtIn: boolean, addedAt: string): SkillRowData => ({ name, description: 'd', instructions: 'body', builtIn, enabled: true, addedAt });
const noop = (): void => undefined;
const html = (s: SkillRowData | null): string => renderToStaticMarkup(<SkillEditor skill={s} onSave={noop} onCancel={noop} onDelete={noop} onDuplicate={noop} />);

describe('SK4 validation (11 §4)', () => {
  it('an invalid name gives name_format on the Name field', () => {
    expect(validateDraft({ name: 'Bad Name', description: 'd', instructions: '' })).toEqual({ field: 'name', message: 'Name must be lowercase letters, digits and single hyphens, 1–64 chars' });
    expect(validateDraft({ name: 'a--b', description: 'd', instructions: '' })?.field).toBe('name');
    expect(validateDraft({ name: '', description: 'd', instructions: '' })?.field).toBe('name');
  });
  it('a valid draft passes; an empty description gives description_length', () => {
    expect(validateDraft({ name: 'my-skill', description: 'd', instructions: '' })).toBeNull();
    expect(validateDraft({ name: 'my-skill', description: '', instructions: '' })?.message).toBe('Description must be 1–1024 characters');
  });
});

describe('SK2/SK4 editor markup', () => {
  it('a built-in shows Duplicate and no Save skill or Delete', () => {
    const h = html(skill('b', true, 'x'));
    expect(h).toContain('Duplicate');
    expect(h).not.toContain('Save skill');
    expect(h).not.toContain('>Delete<');
  });
  it('yours shows Delete, Cancel and Save skill; New skill is titled and has no Delete', () => {
    const h = html(skill('y', false, 'x'));
    for (const t of ['Edit skill', 'Yours', 'Delete', 'Cancel', 'Save skill']) expect(h).toContain(t);
    const n = html(null);
    expect(n).toContain('New skill');
    expect(n).not.toContain('>Delete<');
  });
  it('the delete dialog copy names the skill; a Yours copy added now sorts first', () => {
    expect(deleteSkillTitle('x')).toBe('Delete x?');
    expect(DELETE_SKILL_TEXT).toContain('trash');
    const rows = [skill('b', true, '2026-01-01'), skill('b-copy', false, '2026-12-01')];
    expect(visibleSkills(rows, 'all')[0]?.name).toBe('b-copy');
  });
});
