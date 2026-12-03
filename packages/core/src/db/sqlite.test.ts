import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openSqlite } from './sqlite';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-sqlite-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('applies the 02 §1 pragmas', () => {
  const db = openSqlite(join(dir, 'x.db'));
  expect(db.pragma('journal_mode', { simple: true })).toBe('wal');
  expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  expect(db.pragma('synchronous', { simple: true })).toBe(1); // NORMAL
  expect(db.pragma('busy_timeout', { simple: true })).toBe(5000);
  expect(db.pragma('temp_store', { simple: true })).toBe(2); // MEMORY
  db.close();
});
