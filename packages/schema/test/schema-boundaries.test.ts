import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

// dependency-cruiser paths are cwd-relative (Q-F-4): always run from the repo root.
function depcruise(target: string) {
  const r = spawnSync('pnpm', ['exec', 'depcruise', target, '--config', '.dependency-cruiser.cjs'], {
    cwd: repoRoot,
    encoding: 'utf8',
    // pnpm is a .cmd shim on Windows; args are constants, never user input.
    shell: process.platform === 'win32',
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

describe('schema import boundaries (dependency-cruiser)', () => {
  it('fails when schema imports a node built-in', () => {
    const r = depcruise('packages/schema/test/fixtures/boundaries/imports-node.ts');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('schema-only-zod-no-node');
  }, 30_000);

  it('fails when schema imports electron', () => {
    const r = depcruise('packages/schema/test/fixtures/boundaries/imports-electron.ts');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('schema-only-zod-no-node');
  }, 30_000);

  it('passes on the clean schema src', () => {
    const r = depcruise('packages/schema/src');
    expect(r.out).not.toContain('schema-only-zod-no-node');
    expect(r.status).toBe(0);
  }, 30_000);
});
