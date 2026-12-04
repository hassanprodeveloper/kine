// Migration 0021 (V12-T06): credit_entry table.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0021-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('creates credit_entry, checks kind/ownership, nulls asset_id on asset delete, FK check clean', () => {
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT name FROM sqlite_master WHERE name='credit_entry'").get()).toEqual({ name: 'credit_entry' });
    p.sqlite.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','take','a.png','ready','imported',1)");
    const ins = (id: string, kind: string, own: string, cleared = 0) =>
      p.sqlite.prepare("INSERT INTO credit_entry (id,kind,name,ownership,asset_id,cleared,created_at,updated_at) VALUES (?,?,'n',?,'a1',?,1,1)").run(id, kind, own, cleared);
    ins('c1', 'asset', 'user_owned');
    expect(() => ins('c2', 'bogus', 'user_owned')).toThrow(/CHECK/);
    expect(() => ins('c3', 'asset', 'bogus')).toThrow(/CHECK/);
    expect(() => ins('c4', 'asset', 'user_owned', 2)).toThrow(/CHECK/);
    p.sqlite.exec("DELETE FROM asset WHERE id='a1'");
    expect(p.sqlite.prepare('SELECT asset_id FROM credit_entry').get()).toEqual({ asset_id: null });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
