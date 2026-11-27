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
