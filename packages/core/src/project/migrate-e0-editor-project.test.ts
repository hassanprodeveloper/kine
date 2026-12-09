// Migration 0024 (E0-T04): editor_project table.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0024-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('creates editor_project, refuses a second row id, FK check clean', () => {
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT name FROM sqlite_master WHERE name='editor_project'").get()).toEqual({ name: 'editor_project' });
    const ins = (id: string) => p.sqlite.prepare("INSERT INTO editor_project (id,version,doc_json,rev,updated_at) VALUES (?,1,'{}',1,1)").run(id);
    ins('editor');
    expect(() => ins('other')).toThrow(/CHECK/);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
