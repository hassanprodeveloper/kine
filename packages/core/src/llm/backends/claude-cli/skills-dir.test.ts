import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildArgs } from './args';
import { systemWithSkills } from './skills-dir';
import { NdjsonSplitter, findResult, initInfo } from './stream';

describe('systemWithSkills', () => {
  it('no skills: the system text is unchanged', () => {
    expect(systemWithSkills('SYS', undefined)).toBe('SYS');
    expect(systemWithSkills('SYS', [])).toBe('SYS');
  });
  it('appends each body headed "## Skill: <name>" in order', () => {
    const t = systemWithSkills('SYS', [{ name: 'alpha', body: 'A body\n' }, { name: 'beta', body: 'B body' }]);
    expect(t).toBe('SYS\n\n## Skill: alpha\n\nA body\n\n## Skill: beta\n\nB body\n');
  });
  it('adds no flag: args are the same with and without skills', () => {
    const base = { stepId: 's', runId: 'r', sessionId: 'x', system: 'S', user: 'u', attachments: [], outputSchema: {}, workingDir: '.', timeoutMs: 1 };
    const settings = { model: '', effort: '', inheritUserConfig: false };
    const a = buildArgs({ req: base, settings, systemFile: '/t/system.md' });
    const b = buildArgs({ req: { ...base, skills: [{ name: 'a', body: 'b' }] }, settings, systemFile: '/t/system.md' });
    expect(b).toEqual(a);
    expect(a).not.toContain('--add-dir');
  });
});

describe('skills-run.jsonl contract (S6-T23)', () => {
  it('replays through the stream parser: init and a success result', () => {
    const text = readFileSync(fileURLToPath(new URL('./__fixtures__/skills-run.jsonl', import.meta.url)), 'utf8');
    const sp = new NdjsonSplitter();
    sp.push(text);
    sp.end();
    expect(sp.events.length).toBeGreaterThan(3);
    expect(initInfo(sp.events).version).toBeDefined();
    const r = findResult(sp.events);
    expect(r?.is_error).not.toBe(true);
  });
});
