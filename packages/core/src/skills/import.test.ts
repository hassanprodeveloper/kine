import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importSkill, skillsDir } from './store';

const MD = '---\nname: cine\ndescription: D\n---\nBody\n';
function rig() {
  const root = mkdtempSync(join(tmpdir(), 'kine-import-'));
  const roots = { userData: join(root, 'ud'), resources: join(root, 'res') };
  const src = join(root, 'cine');
  mkdirSync(src, { recursive: true });
  return { root, roots, src };
}
const state = { added: {}, disabled: [] as string[] };
const stored = (r: { roots: { userData: string; resources: string } }) => (existsSync(skillsDir(r.roots)) ? readdirSync(skillsDir(r.roots)) : []);

describe('importSkill', () => {
  it('copies the whole folder and sets skills.added', async () => {
    const t = rig();
    writeFileSync(join(t.src, 'SKILL.md'), MD);
    mkdirSync(join(t.src, 'refs'));
    writeFileSync(join(t.src, 'refs', 'a.md'), 'x');
    const r = await importSkill(t.roots, state, t.src, '2026-12-02T00:00:00.000Z');
    expect(r).toMatchObject({ ok: true, name: 'cine', state: { added: { cine: '2026-12-02T00:00:00.000Z' } } });
    expect(existsSync(join(skillsDir(t.roots), 'cine', 'refs', 'a.md'))).toBe(true);
  });
  it('refuses a missing SKILL.md', async () => {
    const t = rig();
    expect(await importSkill(t.roots, state, t.src, 'n')).toEqual({ ok: false, code: 'skill_md_missing' });
    expect(stored(t)).toEqual([]);
  });
  it('refuses invalid frontmatter', async () => {
    const t = rig();
    writeFileSync(join(t.src, 'SKILL.md'), '---\nname: cine\n');
    expect(await importSkill(t.roots, state, t.src, 'n')).toEqual({ ok: false, code: 'frontmatter_yaml' });
    expect(stored(t)).toEqual([]);
  });
  it('refuses a taken name', async () => {
    const t = rig();
    writeFileSync(join(t.src, 'SKILL.md'), MD);
    mkdirSync(join(skillsDir(t.roots), 'cine'), { recursive: true });
    expect(await importSkill(t.roots, state, t.src, 'n')).toEqual({ ok: false, code: 'name_taken' });
  });
  it('refuses a symlink, also one pointing outside', async () => {
    const t = rig();
    writeFileSync(join(t.src, 'SKILL.md'), MD);
    symlinkSync(t.root, join(t.src, 'out'));
    expect(await importSkill(t.roots, state, t.src, 'n')).toEqual({ ok: false, code: 'import_unsafe' });
    expect(stored(t)).toEqual([]);
  });
  it('refuses 51 files and 6 MB', async () => {
    const t = rig();
    writeFileSync(join(t.src, 'SKILL.md'), MD);
    for (let i = 0; i < 50; i++) writeFileSync(join(t.src, `f${i}`), 'x');
    expect(await importSkill(t.roots, state, t.src, 'n')).toEqual({ ok: false, code: 'import_too_large' });
    const u = rig();
    writeFileSync(join(u.src, 'SKILL.md'), MD);
    writeFileSync(join(u.src, 'big'), Buffer.alloc(6 * 1024 * 1024));
    expect(await importSkill(u.roots, state, u.src, 'n')).toEqual({ ok: false, code: 'import_too_large' });
    expect(stored(u)).toEqual([]);
  });
});
