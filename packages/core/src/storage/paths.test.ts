import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveInside, toRelPosix } from './paths';

let root: string;
let outside: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kine-paths-'));
  outside = mkdtempSync(join(tmpdir(), 'kine-outside-'));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(outside, { recursive: true, force: true });
});

describe('resolveInside (12 §7)', () => {
  it('resolves a relative path inside the root, existing or not', () => {
    expect(resolveInside(root, 'script/v001.md')).toMatch(/script[\\/]v001\.md$/);
    mkdirSync(join(root, 'a'));
    expect(resolveInside(root, 'a')).toMatch(/[\\/]a$/);
  });
  it('allows names that merely start with two dots', () => {
    expect(resolveInside(root, '..hidden/x.txt')).toMatch(/[\\/]\.\.hidden[\\/]x\.txt$/);
    expect(toRelPosix(root, join(root, '..hidden', 'x'))).toBe('..hidden/x');
  });
  it('allows inner .. that stays inside', () => {
    expect(resolveInside(root, 'a/../b.txt')).toMatch(/[\\/]b\.txt$/);
  });
  it.each(['..', '../x', 'a/../../x', '..\\x'])('rejects escape %j', (rel) => {
    expect(() => resolveInside(root, rel)).toThrow(/outside/);
  });
  it.each(['/etc/passwd', 'C:\\Windows', 'C:/x', '\\\\server\\share'])('rejects absolute %j', (rel) => {
    expect(() => resolveInside(root, rel)).toThrow(/absolute/);
  });
  it('rejects an empty path and NUL bytes', () => {
    expect(() => resolveInside(root, '')).toThrow();
    expect(() => resolveInside(root, 'a\0b')).toThrow();
  });
  it('rejects a symlinked directory that points outside', () => {
    symlinkSync(outside, join(root, 'link'), 'dir');
    expect(() => resolveInside(root, 'link/secret.txt')).toThrow(/outside/);
    expect(() => resolveInside(root, 'link')).toThrow(/outside/);
  });
  it('rejects a symlinked file that points outside', () => {
    writeFileSync(join(outside, 'f'), 'x');
    symlinkSync(join(outside, 'f'), join(root, 'f'), 'file');
    expect(() => resolveInside(root, 'f')).toThrow(/outside/);
  });
  it('rejects a dangling symlink', () => {
    symlinkSync(join(outside, 'missing'), join(root, 'dangling'));
    expect(() => resolveInside(root, 'dangling')).toThrow();
  });
  it('allows a symlink that stays inside', () => {
    mkdirSync(join(root, 'real'));
    symlinkSync(join(root, 'real'), join(root, 'alias'), 'dir');
    expect(() => resolveInside(root, 'alias/x.txt')).not.toThrow();
  });
});

describe('toRelPosix', () => {
  it('returns a forward-slash path relative to the root', () => {
    expect(toRelPosix(root, join(root, 'a', 'b.txt'))).toBe('a/b.txt');
  });
  it('rejects a path outside the root', () => {
    expect(() => toRelPosix(root, outside)).toThrow(/outside/);
  });
});
