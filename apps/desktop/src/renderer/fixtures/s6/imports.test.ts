import { describe, expect, it } from 'vitest';

// Every renderer source file as text, keyed by its path from the renderer root (`App.tsx`, `fixtures/s6/seed.ts`);
// the web tsconfig has no node types, so the files come through Vite's glob.
const RAW = import.meta.glob<string>('../../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
// Glob keys are relative to this file (`fixtures/s6/`); resolve them to paths from the renderer root.
function fromRoot(key: string): string {
  const out = ['fixtures', 's6'];
  for (const part of key.split('/')) {
    if (part === '..') out.pop();
    else if (part !== '.') out.push(part);
  }
  return out.join('/');
}
const SOURCES = Object.entries(RAW).map(([key, src]) => ({ path: fromRoot(key), src }));

/** Every module specifier a file imports, statically or dynamically. */
function specifiers(src: string): string[] {
  return [...src.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g)].map((m) => m[1] as string);
}

const source = (path: string): string => SOURCES.find((f) => f.path === path)?.src ?? '';

describe('S6 fixture isolation (release builds hold no S6 fixture chunk)', () => {
  it('reads the renderer sources', () => {
    expect(SOURCES.length).toBeGreaterThan(50);
    expect(source('App.tsx')).not.toBe('');
    expect(source('fixtures/s6/seed.ts')).not.toBe('');
  });

  it('no file outside R/fixtures/ imports fixtures/s6', () => {
    const offenders = SOURCES.filter((f) => !f.path.startsWith('fixtures/'))
      .filter((f) => specifiers(f.src).some((s) => /(^|\/)fixtures\/s6(\/|$)/.test(s)))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  // `fixtures/index` statically imports `./s6`, so a production import of it (or of FixtureRoot) would pull the S6 modules in.
  it('only App.tsx imports fixtures/index or fixtures/FixtureRoot from outside fixtures/', () => {
    const entry = /(^|\/)fixtures(\/index|\/FixtureRoot)?$/;
    const importers = SOURCES.filter((f) => !f.path.startsWith('fixtures/') && !f.path.includes('.test.'))
      .filter((f) => specifiers(f.src).some((s) => entry.test(s)))
      .map((f) => f.path);
    expect(importers).toEqual(['App.tsx']);
  });

  it('inside fixtures/, the S6 modules are reached only from fixtures/index.ts and FixtureRoot.tsx', () => {
    const importers = SOURCES.filter((f) => f.path.startsWith('fixtures/') && !f.path.startsWith('fixtures/s6/'))
      .filter((f) => specifiers(f.src).some((s) => /(^|\/)s6(\/|$)/.test(s)))
      .map((f) => f.path)
      .sort();
    expect(importers).toEqual(['fixtures/FixtureRoot.tsx', 'fixtures/index.ts']);
  });

  it('FixtureRoot loads S6LiveFixture only through a lazy import', () => {
    const src = source('fixtures/FixtureRoot.tsx');
    expect(src).toMatch(/lazy\(\(\) => import\('\.\/s6\/S6LiveFixture'\)\)/);
    expect(src).not.toMatch(/^import .*S6LiveFixture/m);
  });

  it('App.tsx reaches FixtureRoot only through the gated lazy import', () => {
    expect(source('App.tsx')).toMatch(/__KINE_TEST_MODE__ \|\| import\.meta\.env\.DEV \? lazy\(\(\) => import\('\.\/fixtures\/FixtureRoot'\)\)/);
  });
});
