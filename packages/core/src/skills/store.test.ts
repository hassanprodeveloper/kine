import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppSettingsSchema } from '@kine/schema';
import { buildSkillMd, parseSkillMd } from './frontmatter';
import { duplicateSkill, listSkills, saveSkill, setEnabled, deleteGuard, stateAfterDelete, type SkillRoots, type SkillState } from './store';
import { skillWarnings, validateSkillFields } from './validate';

let r: SkillRoots;
const empty: SkillState = { added: {}, disabled: [], imported: {} };
const NOW = '2026-12-02T10:00:00.000Z';

beforeEach(() => {
  const root = mkdtempSync(join(tmpdir(), 'kine-skills-'));
  r = { userData: join(root, 'ud'), resources: join(root, 'res') };
});

function builtin(name: string): void {
  const d = join(r.resources, 'skills', name);
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'SKILL.md'), buildSkillMd({ name, description: 'Built in', extra: '', body: 'Do it.\n' }));
}
const save = (p: Partial<Parameters<typeof saveSkill>[2]> = {}, s = empty, now = NOW) =>
  saveSkill(r, s, { name: 'a-skill', description: 'Desc', instructions: 'Body\n', ...p }, now);

describe('validation (11 §4)', () => {
  it.each([['A'], [''], ['a--b'], ['-a'], ['a-'], ['x'.repeat(65)]])('name_format %j', (name) => {
    expect(validateSkillFields({ name, description: 'd' })).toBe('name_format');
  });
  it('description_length', () => {
    expect(validateSkillFields({ name: 'a', description: '' })).toBe('description_length');
    expect(validateSkillFields({ name: 'a', description: 'x'.repeat(1025) })).toBe('description_length');
  });
  it('xml_tags', () => {
    expect(validateSkillFields({ name: 'a', description: 'use <b>this</b>' })).toBe('xml_tags');
  });
  it('body_long warning above ~5,000 tokens', () => {
    expect(skillWarnings('x'.repeat(20_001))).toEqual(['body_long']);
    expect(skillWarnings('short')).toEqual([]);
  });
  it('name_taken on create and on rename, frontmatter_yaml on a broken existing file', async () => {
    expect((await save()).ok).toBe(true);
    expect(await save()).toEqual({ ok: false, code: 'name_taken' });
    await save({ name: 'other' });
    expect(await save({ name: 'other', previousName: 'a-skill' })).toEqual({ ok: false, code: 'name_taken' });
    writeFileSync(join(r.userData, 'skills', 'a-skill', 'SKILL.md'), '---\nname: a\n  : bad\nnot yaml\n---\nx');
    expect(await save({ previousName: 'a-skill' })).toEqual({ ok: false, code: 'frontmatter_yaml' });
  });
});

describe('save', () => {
  it('writes a SKILL.md that parses back to the same name, description and body', async () => {
    const description = 'One paragraph: one beat per shot. "Use" when writing.';
    const res = await save({ description, instructions: 'Line 1\n\nLine 2\n' });
    expect(res.ok && res.state.added['a-skill']).toBe(NOW);
    const p = parseSkillMd(readFileSync(join(r.userData, 'skills', 'a-skill', 'SKILL.md'), 'utf8'));
    expect(p).toMatchObject({ ok: true, name: 'a-skill', description, body: 'Line 1\n\nLine 2\n' });
  });
  it('keeps unknown frontmatter keys and extra files; rename moves folder and settings entries', async () => {
    const d = join(r.userData, 'skills', 'old');
    mkdirSync(join(d, 'references'), { recursive: true });
    writeFileSync(join(d, 'references', 'n.md'), 'notes');
    writeFileSync(join(d, 'SKILL.md'), '---\nname: old\ndescription: d\nallowed-tools: Read Grep\nmetadata:\n  author: me\n---\nB');
    const res = await save({ name: 'new', previousName: 'old', description: 'd2', instructions: 'B2' }, { added: { old: 'T0' }, disabled: ['old'], imported: { old: { from: '/src/old', sha256: 'h' } } });
    expect(res).toMatchObject({ ok: true, state: { added: { new: 'T0' }, disabled: ['new'], imported: { new: { from: '/src/old', sha256: 'h' } } } });
    expect(res.ok && res.state.imported).not.toHaveProperty('old');
    expect(existsSync(d)).toBe(false);
    const nd = join(r.userData, 'skills', 'new');
    expect(readFileSync(join(nd, 'references', 'n.md'), 'utf8')).toBe('notes');
    const text = readFileSync(join(nd, 'SKILL.md'), 'utf8');
    expect(text).toContain('allowed-tools: Read Grep\nmetadata:\n  author: me\n');
    expect(parseSkillMd(text)).toMatchObject({ name: 'new', description: 'd2', body: 'B2' });
  });
  it('refuses to save a built-in', async () => {
    builtin('core');
    expect(await save({ name: 'core', previousName: 'core' })).toEqual({ ok: false, code: 'built_in' });
    expect(await save({ name: 'core' })).toEqual({ ok: false, code: 'name_taken' });
  });
});

describe('duplicate, delete, enable, list', () => {
  it('duplicates a built-in into Yours with a free -copy name', async () => {
    builtin('core');
    const a = await duplicateSkill(r, empty, 'core', NOW);
    expect(a).toMatchObject({ ok: true, name: 'core-copy' });
    const b = await duplicateSkill(r, empty, 'core', NOW);
    expect(b).toMatchObject({ ok: true, name: 'core-copy-2' });
    expect(parseSkillMd(readFileSync(join(r.userData, 'skills', 'core-copy', 'SKILL.md'), 'utf8'))).toMatchObject({ name: 'core-copy' });
    expect(listSkills(r, a.ok ? a.state : empty).find((s) => s.name === 'core-copy')?.builtIn).toBe(false);
  });
  it('refuses to delete a built-in; resolves a user folder path', async () => {
    builtin('core');
    expect(deleteGuard(r, 'core')).toBe('built_in');
    await save();
    expect(deleteGuard(r, 'a-skill')).toBe(join(r.userData, 'skills', 'a-skill'));
    expect(deleteGuard(r, 'nope')).toBe('not_found');
  });
  it('set-enabled shows in the list; order is newest first', async () => {
    let s = empty;
    for (const [n, t] of [['one', '2026-01-01T00:00:00.000Z'], ['two', '2026-03-01T00:00:00.000Z'], ['three', '2026-02-01T00:00:00.000Z']] as const) {
      const x = await save({ name: n }, s, t);
      if (x.ok) s = x.state;
    }
    const en = setEnabled(r, s, 'two', false);
    expect(en.ok).toBe(true);
    const rows = listSkills(r, en.ok ? en.state : s);
    expect(rows.map((x) => x.name)).toEqual(['two', 'three', 'one']);
    expect(rows.map((x) => x.enabled)).toEqual([false, true, true]);
    expect(setEnabled(r, s, 'ghost', true)).toEqual({ ok: false, code: 'not_found' });
  });
  it('deleting an imported skill drops its imported entry', () => {
    const s: SkillState = { added: { a: 'T', b: 'T' }, disabled: ['a'], imported: { a: { from: '/x', sha256: 'h' }, b: { from: '/y', sha256: 'i' } } };
    expect(stateAfterDelete(s, 'a')).toEqual({ added: { b: 'T' }, disabled: [], imported: { b: { from: '/y', sha256: 'i' } } });
  });
  it('absent skills settings parse to [] and {}', () => {
    const s = AppSettingsSchema.parse({});
    expect(s['skills.disabled']).toEqual([]);
    expect(s['skills.added']).toEqual({});
    expect(s['skills.imported']).toEqual({});
  });
});
