// Migration 0008 (S19-T04, DL-98 (3)): card_kind_check gains `sheet_companion`; existing card rows are kept as they were.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0008-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const CARDS = 'SELECT * FROM card ORDER BY id';

it('a v7 project migrates with its card rows unchanged, and a companion card then inserts once per look', () => {
  const v7 = join(dir, 'migrations-v7');
  mkdirSync(join(v7, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 8);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v7, `${e.tag}.sql`));
  writeFileSync(join(v7, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, v7);
  db.exec(`
    INSERT INTO node (id,type,canvas,ref_id,idem_key,state,created_at,updated_at) VALUES ('n1','sheet','root',NULL,'k1','ready',1,1);
    INSERT INTO card (id,node_id,kind,look_id,take_count) VALUES ('c1','n1','sheet','l1',2), ('c2','n1','studio',NULL,0);
  `);
  const before = db.prepare(CARDS).all();
  db.close();

  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare(CARDS).all()).toEqual(before);
    const ins = "INSERT INTO card (id,node_id,kind,look_id) VALUES (?,'n1',?,'l1')";
    p.sqlite.prepare(ins).run('c3', 'sheet_companion');
    expect(() => p.sqlite.prepare(ins).run('c4', 'sheet_companion')).toThrow();
    expect(() => p.sqlite.prepare(ins).run('c5', 'bogus')).toThrow();
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
