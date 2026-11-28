import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// Reads the G1 pattern from scripts/guard.sh itself (single source) and greps a fixture with it.
function g1Hits(fixture: string): string {
  const script = `eval "$(grep -E '^G1_PATTERN=' scripts/guard.sh)"; test -n "$G1_PATTERN" && grep -nE -- "$G1_PATTERN" ${fixture}`;
  const r = spawnSync('bash', ['-c', script], { cwd: repoRoot, encoding: 'utf8' });
  return r.stdout;
}

describe('guard G1 pattern (scripts/guard.sh)', () => {
  it('catches a bare side-effect import of electron', () => {
    expect(g1Hits('packages/core/test/fixtures/boundaries/side-effect-electron.ts')).toContain("import 'electron'");
  });

  it('catches a dynamic import of react', () => {
    expect(g1Hits('packages/core/test/fixtures/boundaries/side-effect-electron.ts')).toContain("import('react')");
  });

  it('still catches from-imports', () => {
    expect(g1Hits('packages/core/test/fixtures/boundaries/imports-react.ts')).toContain("import 'react'");
  });
});

// G10: raw colour literals in the renderer (13 §14, DL-38). Pattern read from scripts/guard.sh.
function g10Hits(fixture: string): string {
  const script = `eval "$(grep -E '^G10_PATTERN=' scripts/guard.sh)"; test -n "$G10_PATTERN" && grep -nE -- "$G10_PATTERN" ${fixture}`;
  return spawnSync('bash', ['-c', script], { cwd: repoRoot, encoding: 'utf8' }).stdout;
}

describe('guard G10 pattern (scripts/guard.sh)', () => {
  it('hits a hex colour literal', () => {
    expect(g10Hits('packages/core/test/fixtures/boundaries/raw-hex.tsx')).toContain('#ff00aa');
  });

  it('renderer styles hold no colour literal; colours live in the design tokens.css (DL-48)', () => {
    const r = spawnSync(
      'bash',
      ['-c', `grep -rnE --include='*.css' --exclude='tokens.css' -- '#[0-9a-fA-F]{3,8}\\b' apps/desktop/src/renderer/styles`],
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(r.stdout).toBe('');
    expect(g10Hits('docs/kine-system-design-handoff/design/tokens/tokens.css')).toContain('#121212');
  });
});

// G10 (type): literal font sizes / line heights in the renderer (13 §14.1). Input piped on stdin.
function g10TypeHits(css: string): string {
  const script = `eval "$(grep -E '^G10_TYPE_PATTERN=' scripts/guard.sh)"; test -n "$G10_TYPE_PATTERN" && grep -nE -- "$G10_TYPE_PATTERN"`;
  return spawnSync('bash', ['-c', script], { cwd: repoRoot, encoding: 'utf8', input: css }).stdout;
}

describe('guard G10 type pattern (scripts/guard.sh)', () => {
  it('hits literal font-size, line-height and font shorthand sizes', () => {
    expect(g10TypeHits('.a { font-size: 13px; }')).toContain('font-size: 13px');
    expect(g10TypeHits('.a { line-height: 1.4; }')).toContain('line-height: 1.4');
    expect(g10TypeHits('.a { font: 500 14px/20px sans-serif; }')).toContain('font: 500 14px/20px');
  });

  it('hits a stale var(--font-size-*) reference', () => {
    expect(g10TypeHits('.a { font-size: var(--font-size-14); }')).toContain('var(--font-size-14)');
  });

  it('passes token-based declarations', () => {
    expect(g10TypeHits('.a { font-size: var(--text-sm); line-height: var(--text-sm-lh); font: inherit; }')).toBe('');
  });
});
