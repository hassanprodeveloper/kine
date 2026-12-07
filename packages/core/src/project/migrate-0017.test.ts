// Migration 0017 (V14-T05): idea table (02 §3); existing data untouched.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';
import { buildV3Db } from './__fixtures__/v3-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0017-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seed0016(): void {
  const old = join(dir, 'migrations-v16');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 17);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',16,1,1)").run();
  db.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S001_a')");
  db.close();
}

const dump = (p: { sqlite: { prepare(s: string): { all(): Record<string, unknown>[] } } }) =>
  JSON.stringify(['scene', 'shot', 'take', 'card'].map((t) => p.sqlite.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()).map((rows) => rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'sound_json' && k !== 'sequence_id'))))); // sound_json (0020) and sequence_id (0023) are added by later migrations

it('adds an empty idea table, leaves data unchanged, FK check clean', () => {
  seed0016();
  const before = openSqlite(join(dir, 'project.db'));
  const snap = dump({ sqlite: before });
  before.close();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT COUNT(*) AS n FROM idea').get()).toEqual({ n: 0 });
    expect(dump(p)).toBe(snap);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    p.sqlite.exec("INSERT INTO node (id,type,canvas,idem_key,state,approval,x,y,created_at,updated_at) VALUES ('n1','idea','root','idea','ready','none',0,0,1,1)");
    p.sqlite.prepare("INSERT INTO idea (id,node_id,updated_at) VALUES ('i1','n1',1)").run();
    expect(p.sqlite.prepare('SELECT premise, logline, acts_json FROM idea').get()).toEqual({ premise: '', logline: null, acts_json: null });
    expect(() => p.sqlite.prepare("INSERT INTO idea (id,node_id,updated_at) VALUES ('i2','n1',1)").run()).toThrow(/UNIQUE/);
    expect(() => p.sqlite.prepare("INSERT INTO idea (id,node_id,updated_at) VALUES ('i3','nope',1)").run()).toThrow(/FOREIGN/);
  } finally {
    p.close();
  }
});

it('v3 fixture opens to the latest version with idea present', () => {
  buildV3Db(dir);
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare("SELECT name FROM sqlite_master WHERE name='idea'").get()).toEqual({ name: 'idea' });
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
