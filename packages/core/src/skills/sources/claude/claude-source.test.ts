import { createHash } from 'node:crypto';
import fs, { chmodSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import fsp from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeClaudeLayout, type ClaudeLayout } from './__fixtures__/layout.js';
import { resolveConfigDir } from './config-dir.js';
import { CLAUDE_MODELS } from '../../../llm/backends/claude-cli/models.js';
import { createClaudeSkillSource } from './index.js';

let layout: ClaudeLayout;
beforeEach(() => {
  layout = makeClaudeLayout();
});
afterEach(() => {
  vi.restoreAllMocks();
  layout.cleanup();
});

const sha = (s: string | Buffer): string => createHash('sha256').update(s).digest('hex');
const scan = async (dir = layout.dir) => createClaudeSkillSource({ configDir: () => dir }).scan();

function snapshot(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = join(d, e.name);
      const st = lstatSync(p);
      const mode = (st.mode & 0o7777).toString(8);
      if (st.isDirectory()) {
        out.push(`d ${p} ${mode}`);
        if ((st.mode & 0o400) !== 0) walk(p);
      } else out.push(`${st.isSymbolicLink() ? 'l' : 'f'} ${p} ${mode} ${st.isFile() ? sha(readFileSync(p)) : ''}`);
    }
  };
  walk(dir);
  return out;
}

describe('claude skill source', () => {
  it('lists the fixture skills and the skipped entries', async () => {
    const r = await scan();
    if (r.status !== 'ok') throw new Error('not ok');
    expect(r.skills.map((s) => [s.name, s.plugin]).sort()).toEqual([
      ['nested-lens', null],
      ['plugin-color', 'fake-plugin'],
      ['storyboard-helper', null],
    ]);
    for (const s of r.skills) {
      expect(s.id).toBe(sha(s.realPath));
      expect(s.sha256).toBe(sha(readFileSync(join(s.realPath, 'SKILL.md'))));
    }
    const sk = Object.fromEntries(r.skipped.map((e) => [e.relPath.split('/').pop(), e.why]));
    expect(sk['broken-frontmatter']).toBe('invalid');
    if (layout.symlink) expect(sk['linked-skill']).toBe('symlink');
    if (layout.unreadable) expect(sk['locked']).toBe('denied');
    expect(sk['no-skill-file']).toBeUndefined();
    expect(sk['off-plugin']).toBeUndefined();
    const text = JSON.stringify(r);
    for (const bad of ['DO-NOT-READ', 'outside-secret-skill', 'Fixture skill body']) expect(text).not.toContain(bad);
    for (const e of r.skipped) expect(e.relPath.startsWith('/')).toBe(false);
  });

  it('is read-only and reads only allowed files', async () => {
    const before = snapshot(layout.dir);
    const names = ['writeFile', 'appendFile', 'rename', 'mkdir', 'chmod', 'symlink', 'rm', 'unlink', 'copyFile', 'watch'] as const;
    const writes: string[] = [];
    for (const target of [fs, fsp] as unknown as Record<string, unknown>[]) {
      for (const n of names) {
        if (typeof target[n] === 'function') {
          (vi.spyOn(target as never, n as never) as unknown as { mockImplementation: (f: () => never) => void }).mockImplementation((() => {
            writes.push(n);
            throw new Error('write');
          }) as () => never);
        }
      }
    }
    const reads: string[] = [];
    const orig = fsp.readFile.bind(fsp);
    vi.spyOn(fsp, 'readFile').mockImplementation(((p: string, ...a: unknown[]) => {
      reads.push(String(p));
      return (orig as (...x: unknown[]) => unknown)(p, ...a);
    }) as never);
    const origDir = fsp.readdir.bind(fsp);
    const dirs: string[] = [];
    vi.spyOn(fsp, 'readdir').mockImplementation(((p: string, ...a: unknown[]) => {
      dirs.push(String(p));
      return (origDir as (...x: unknown[]) => unknown)(p, ...a);
    }) as never);
    await scan();
    vi.restoreAllMocks();
    expect(writes).toEqual([]);
    expect(reads.length).toBeGreaterThan(0);
    for (const p of reads) {
      expect(p.includes(`${layout.outside}`)).toBe(false);
      expect(/(\/SKILL\.md|\/settings\.json|\/plugins\/installed_plugins\.json)$/.test(p)).toBe(true);
    }
    for (const p of dirs) expect(p.includes(layout.outside)).toBe(false);
    expect(snapshot(layout.dir)).toEqual(before);
  });

  it.runIf(process.platform !== 'win32' && !(process.getuid && process.getuid() === 0))('skills/ chmod 000 is denied', async () => {
    chmodSync(join(layout.dir, 'skills'), 0o000);
    expect(await scan()).toEqual({ status: 'not_available', reason: 'denied' });
  });

  it('missing skills/ is missing', async () => {
    if (layout.unreadable) chmodSync(join(layout.dir, 'skills', 'locked'), 0o755);
    rmSync(join(layout.dir, 'skills'), { recursive: true, force: true });
    expect(await scan()).toEqual({ status: 'not_available', reason: 'missing' });
  });

  it('without settings.json lists the home skills only', async () => {
    rmSync(join(layout.dir, 'settings.json'));
    const r = await scan();
    if (r.status !== 'ok') throw new Error('not ok');
    expect(r.skills.map((s) => s.name).sort()).toEqual(['nested-lens', 'storyboard-helper']);
  });

  it('reads installed_plugins.json as an array; duplicate install paths give one skill', async () => {
    const p = 'plugins/cache/fake-market/fake-plugin/1.0.0';
    writeFileSync(
      join(layout.dir, 'plugins', 'installed_plugins.json'),
      JSON.stringify([
        { id: 'fake-plugin@fake-market', scope: 'user', installPath: p },
        { id: 'second@fake-market', installPath: p },
        { id: 'proj@fake-market', scope: 'project', installPath: p },
      ]),
    );
    writeFileSync(
      join(layout.dir, 'settings.json'),
      JSON.stringify({ enabledPlugins: { 'fake-plugin@fake-market': true, 'second@fake-market': true, 'proj@fake-market': true } }),
    );
    const r = await scan();
    if (r.status !== 'ok') throw new Error('not ok');
    expect(r.skills.filter((s) => s.name === 'plugin-color')).toHaveLength(1);
    expect(r.skills).toHaveLength(3);
  });

  it('skips too deep and too large', async () => {
    const deep = join(layout.dir, 'skills', 'a', 'b', 'c', 'd', 'e', 'deep');
    mkdirSync(deep, { recursive: true });
    writeFileSync(join(deep, 'SKILL.md'), '---\nname: deep\ndescription: d\n---\n');
    const big = join(layout.dir, 'skills', 'big');
    mkdirSync(big);
    writeFileSync(join(big, 'SKILL.md'), `---\nname: big\ndescription: d\n---\n${'x'.repeat(2 * 1024 * 1024)}`);
    const r = await scan();
    if (r.status !== 'ok') throw new Error('not ok');
    const sk = Object.fromEntries(r.skipped.map((e) => [e.relPath, e.why]));
    expect(sk['skills/a/b/c/d/e/deep']).toBe('too_deep');
    expect(sk['skills/big']).toBe('too_large');
    expect(r.skills.map((s) => s.name)).not.toContain('deep');
  });
});

describe('resolveConfigDir', () => {
  it('setting wins over env, env over home', () => {
    const base = { homedir: '/home/u' };
    expect(resolveConfigDir({ ...base, setting: '/s', env: { CLAUDE_CONFIG_DIR: '/e' } })).toBe('/s');
    expect(resolveConfigDir({ ...base, setting: '', env: { CLAUDE_CONFIG_DIR: '/e' } })).toBe('/e');
    expect(resolveConfigDir({ ...base, setting: '', env: {} })).toBe(join('/home/u', '.claude'));
  });
});

describe('triage model', () => {
  it('is the haiku entry of the model manifest', () => {
    expect(createClaudeSkillSource({ configDir: () => layout.dir }).triageModel).toBe(CLAUDE_MODELS.find((m) => m.id === 'haiku')!.id);
  });
});
