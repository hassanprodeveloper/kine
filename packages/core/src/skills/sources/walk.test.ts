import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findSkillDirs } from './walk.js';

let root = '';
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('findSkillDirs', () => {
  it('does not descend into a skill folder', async () => {
    root = mkdtempSync(join(tmpdir(), 'kine-walk-'));
    mkdirSync(join(root, 'a', 'references'), { recursive: true });
    writeFileSync(join(root, 'a', 'SKILL.md'), '---\nname: a\ndescription: d\n---\n');
    writeFileSync(join(root, 'a', 'references', 'SKILL.md'), '---\nname: b\ndescription: d\n---\n');
    const r = await findSkillDirs(root, 5);
    expect(r.dirs).toEqual([join(root, 'a')]);
    expect(r.skipped).toEqual([]);
  });
});
