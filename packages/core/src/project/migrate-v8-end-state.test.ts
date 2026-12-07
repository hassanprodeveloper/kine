// Migration 0022 (V8-T03): take.end_state_json.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0022-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seedOld(): void {
  const old = join(dir, 'migrations-old');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.filter((e) => e.tag < '0022');
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p1','P','p',13,1,77);
    INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','scene:s1','k','ready','none',1,1);
    INSERT INTO card (id,node_id,kind) VALUES ('c1','n1','shot_video');
    INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t1','c1',1,'standard','{}','ready',1),('t2','c1',2,'standard','{}','ready',1);`);
  db.close();
}

it('adds a nullable take.end_state_json, existing takes read null, FK check clean, second open is a no-op', () => {
  seedOld();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT id, end_state_json FROM take ORDER BY id').all()).toEqual([{ id: 't1', end_state_json: null }, { id: 't2', end_state_json: null }]);
    expect(p.sqlite.prepare('SELECT updated_at FROM project').get()).toEqual({ updated_at: 77 });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    p.sqlite.prepare("UPDATE take SET end_state_json = '{}' WHERE id = 't1'").run();
  } finally {
    p.close();
  }
  const again = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(again.sqlite.prepare("SELECT end_state_json FROM take WHERE id = 't1'").get()).toEqual({ end_state_json: '{}' });
  } finally {
    again.close();
  }
});
