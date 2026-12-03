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
    shell: process.platform === 'win32',
  });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

describe('llm vendor boundary (Q-1-45)', () => {
  it('fails when code outside backends/ imports a vendor backend', () => {
    const r = depcruise('packages/core/test/fixtures/boundaries/imports-vendor-backend.ts');
    expect(r.status).not.toBe(0);
    expect(r.out).toContain('llm-vendor-only-in-backends');
  }, 30_000);

  it('passes on the llm layer itself (registry/module files and the fake backend are exempt)', () => {
    const r = depcruise('packages/core/src/llm');
    expect(r.out).not.toContain('llm-vendor-only-in-backends');
    expect(r.status).toBe(0);
  }, 30_000);
});
