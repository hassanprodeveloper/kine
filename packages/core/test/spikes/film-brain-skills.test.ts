import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { makeClaudeLayout } from '../../src/skills/sources/claude/__fixtures__/layout.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..');

// Every entry (with mode) and every readable file's hash, so a write, rename or chmod shows up.
function snapshot(root: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    let names: string[] = [];
    try {
      names = readdirSync(d).sort();
    } catch {
      return; // unreadable fixture folder: the entry itself is recorded by the parent
    }
    for (const n of names) {
      const p = join(d, n);
      const st = lstatSync(p);
      const rel = p.slice(root.length);
      if (st.isSymbolicLink()) out.push(`L ${rel}`);
      else if (st.isDirectory()) {
        out.push(`D ${rel} ${(st.mode & 0o777).toString(8)}`);
        walk(p);
      } else out.push(`F ${rel} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`);
    }
  };
  walk(root);
  return out;
}

describe('scripts/spikes/film-brain-skills.sh', () => {
  it.skipIf(process.platform === 'win32')('reports the fixture layout read-only', () => {
    const layout = makeClaudeLayout();
    try {
      expect(existsSync(join(layout.outside, 'linked-skill', 'SKILL.md'))).toBe(true);
      const before = snapshot(layout.dir);
      const beforeOutside = snapshot(layout.outside);
      const r = spawnSync('bash', ['scripts/spikes/film-brain-skills.sh', '--config-dir', layout.dir], {
        cwd: repoRoot,
        encoding: 'utf8',
      });
      const out = r.stdout;
      expect(r.status, r.stderr).toBe(0);

      expect(out).toMatch(/home skills at depth 1 with SKILL\.md: 2\b/);
      expect(out).toMatch(/nested SKILL\.md under skills\/: 1\b/);
      expect(out).toContain('nested SKILL.md depth 2: skills/category/nested-lens/SKILL.md');
      expect(out).toMatch(/skill folders without SKILL\.md: 1\b/);
      expect(out).toContain('skills/no-skill-file');
      expect(out).toMatch(/invalid: 1\b/);
      expect(out).toMatch(/skills\/broken-frontmatter\/SKILL\.md\s+missing-description/);
      expect(out).toMatch(/enabledPlugins: 1 true, 1 false/);
      expect(out).toMatch(/plugin skills \(enabled plugins, depth 10\): 1\b/);
      expect(out).toMatch(/symlinks met \(not followed\): 1\b/);
      expect(out).toContain('linked-skill');
      expect(out).toMatch(/skills\/locked (EACCES|EPERM)/);
      expect(out).toContain('macOS consent prompt shown: <owner fills yes/no>');
      expect(out).toContain('UV-FB-5:');

      expect(out).not.toContain('DO-NOT-READ');
      expect(out).not.toContain('outside-secret-skill');
      expect(out).not.toContain(layout.dir);
      expect(out).not.toContain(dirname(layout.dir));
      expect(out).not.toContain(homedir());

      expect(snapshot(layout.dir)).toEqual(before);
      expect(snapshot(layout.outside)).toEqual(beforeOutside);
      expect(layout.symlink).toBe(true);
    } finally {
      layout.cleanup();
    }
  });

  it('cleanup removes the temp dir, even with an unreadable folder', () => {
    const layout = makeClaudeLayout();
    const root = dirname(layout.dir);
    expect(statSync(root).isDirectory()).toBe(true);
    layout.cleanup();
    expect(existsSync(root)).toBe(false);
  });
});
