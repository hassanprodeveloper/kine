import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveSkills, skillsJson } from './resolve';
import { readProjectSelection, writeProjectSelection } from './selection';
import { listSkills } from './store';

function fakeKv() {
  const m = new Map<string, string>();
  return {
    sqlite: {
      prepare: (sql: string) => ({
        get: (k: string) => (m.has(k) ? { v: m.get(k) } : undefined),
        run: (k: string, v: string) => void m.set(k, v),
        _sql: sql,
      }),
    },
  };
}

describe('selection round trip', () => {
  it('saves per target and step, de-duplicated, empty when none', () => {
    const db = fakeKv();
    expect(readProjectSelection(db, 'n1', 'script.extract')).toEqual([]);
    writeProjectSelection(db, 'n1', 'script.extract', ['b', 'a', 'b']);
    expect(readProjectSelection(db, 'n1', 'script.extract')).toEqual(['b', 'a']);
    expect(readProjectSelection(db, 'n2', 'script.extract')).toEqual([]);
  });
});

describe('resolveSkills', () => {
  const root = mkdtempSync(join(tmpdir(), 'kine-resolve-'));
  const mk = (n: string, body: string): void => {
    mkdirSync(join(root, 'ud', 'skills', n), { recursive: true });
    writeFileSync(join(root, 'ud', 'skills', n, 'SKILL.md'), `---\nname: ${n}\ndescription: d\n---\n${body}\n`);
  };
  mk('one', 'ONE');
  mk('two', 'TWO');
  mk('off', 'OFF');
  const rows = listSkills({ userData: join(root, 'ud'), resources: join(root, 'res') }, { added: {}, disabled: ['off'] });
  it('drops disabled and missing names and keeps list order', () => {
    const r = resolveSkills(rows, ['two', 'off', 'gone', 'one']);
    expect(r.map((x) => x.name)).toEqual(['two', 'one']);
    expect(r[0]!.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.parse(skillsJson(r)!)).toEqual([{ name: 'two', sha256: r[0]!.sha256 }, { name: 'one', sha256: r[1]!.sha256 }]);
  });
  it('no skills records null', () => expect(skillsJson(resolveSkills(rows, ['gone']))).toBeNull());
});
