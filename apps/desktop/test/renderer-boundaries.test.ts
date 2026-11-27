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

describe('renderer import boundaries (dependency-cruiser)', () => {
  it('fails when the renderer imports @kine/core', () => {
    const r = depcruise('apps/desktop/test/fixtures/boundaries/imports-core.ts');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('renderer-no-core');
  }, 30_000);

  it('fails when the renderer imports a node built-in', () => {
    const r = depcruise('apps/desktop/test/fixtures/boundaries/imports-node.ts');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('renderer-no-node');
  }, 30_000);

  it('passes on the clean renderer src', () => {
    const r = depcruise('apps/desktop/src/renderer');
    expect(r.out).not.toContain('renderer-no-');
    expect(r.status).toBe(0);
  }, 30_000);
});
