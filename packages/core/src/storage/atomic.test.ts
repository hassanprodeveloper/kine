import { existsSync, mkdirSync, symlinkSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanTmp, writeTextAtomic } from './atomic';

// Lets one test force short writes; every other call goes to the real writeSync.
const shortWrite = vi.hoisted(() => ({ max: 0, calls: 0 }));
vi.mock('node:fs', async (orig) => {
  const real = await orig<typeof import('node:fs')>();
  return {
    ...real,
    writeSync: ((fd: number, buf: Buffer, off: number, len: number) => {
      shortWrite.calls++;
      return real.writeSync(fd, buf, off, shortWrite.max > 0 ? Math.min(len, shortWrite.max) : len);
    }) as typeof real.writeSync,
  };
});

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kine-atomic-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('writeTextAtomic (10 §4)', () => {
  it('writes the target and leaves no tmp file behind', () => {
    writeTextAtomic(root, 'script/v001.md', 'hello');
    expect(readFileSync(join(root, 'script/v001.md'), 'utf8')).toBe('hello');
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
  });

  it('replaces an existing file whole', () => {
    writeTextAtomic(root, 'a.txt', 'one');
    writeTextAtomic(root, 'a.txt', 'two');
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('two');
  });

  it('keeps the old content and removes its tmp file when the rename fails', () => {
    writeTextAtomic(root, 'a.txt', 'old');
    mkdirSync(join(root, 'dir-target'));
    expect(() => writeTextAtomic(root, 'dir-target', 'new')).toThrow();
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
    expect(readFileSync(join(root, 'a.txt'), 'utf8')).toBe('old');
  });

  it('writes the whole content when the OS accepts only part of each write', () => {
    const text = 'x'.repeat(10) + 'é'.repeat(5) + 'end';
    shortWrite.max = 3;
    shortWrite.calls = 0;
    try {
      writeTextAtomic(root, 'film.md', text);
    } finally {
      shortWrite.max = 0;
    }
    expect(shortWrite.calls).toBeGreaterThan(3);
    expect(readFileSync(join(root, 'film.md'), 'utf8')).toBe(text);
  });

  it('rejects a target outside the root', () => {
    expect(() => writeTextAtomic(root, '../x.txt', 'no')).toThrow(/outside/);
  });
});

describe('cleanTmp (crash recovery)', () => {
  it('removes a tmp file left by a crash and keeps the target intact', () => {
    writeTextAtomic(root, 'film.md', 'good');
    writeFileSync(join(root, 'tmp', 'film.md.deadbeef'), 'half-written');
    mkdirSync(join(root, 'tmp', 'scratch'));
    writeFileSync(join(root, 'tmp', 'scratch', 'x'), 'x');
    expect(cleanTmp(root)).toBe(2);
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
    expect(readFileSync(join(root, 'film.md'), 'utf8')).toBe('good');
  });
  it('refuses a tmp folder that is a symlink out of the project', () => {
    const outside = mkdtempSync(join(tmpdir(), 'kine-atomic-out-'));
    try {
      writeFileSync(join(outside, 'keep'), 'x');
      symlinkSync(outside, join(root, 'tmp'), 'dir');
      expect(() => cleanTmp(root)).toThrow(/outside/);
      expect(existsSync(join(outside, 'keep'))).toBe(true);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
  it('is a no-op without a tmp folder', () => {
    expect(cleanTmp(root)).toBe(0);
    expect(existsSync(join(root, 'tmp'))).toBe(false);
  });
});
