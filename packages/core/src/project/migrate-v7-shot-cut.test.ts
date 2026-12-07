// Migration 0015 (V7-T01): shot_cut table, one backfilled cut per shot.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { buildV2Db, REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';
import { buildV3Db } from './__fixtures__/v3-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0015-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const FULL = JSON.stringify({ shotSize: 'CU', cameraAngle: 'low', cameraMovement: 'dolly', subjectAction: 'she runs', references: [{ kind: 'look', id: 'l1' }] });

function seed0014(): void {
  const old = join(dir, 'migrations-v14');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 15);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',14,1,1)").run();
  db.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S001_a')");
  const ins = db.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,prompt_override) VALUES (?,?,?,?,?,?,?)');
  ins.run('full', 's', 'a', 'SH01', 6, FULL, 'override');
  ins.run('min', 's', 'b', 'SH02', 4.5, '{}', 'from override');
  ins.run('bad', 's', 'c', 'SH03', 3, '{not json', null);
  db.close();
}

const dump = (p: { sqlite: { prepare(s: string): { all(): unknown[] } } }) =>
  JSON.stringify(['shot', 'take', 'card'].map((t) => p.sqlite.prepare(`SELECT * FROM ${t} ORDER BY 1`).all()));

it('backfills one cut per shot from spec_json, leaves other rows alone, and a second open is a no-op', () => {
  seed0014();
  const before = openSqlite(join(dir, 'project.db'));
  const snap = dump({ sqlite: before });
  before.close();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.prepare('SELECT * FROM shot_cut ORDER BY shot_id').all()).toEqual([
      { id: 'bad:1', shot_id: 'bad', ord: 1, start_sec: 0, end_sec: 3, framing: null, angle: null, move: null, action: '', dialogue: null, refs_json: '[]' },
      { id: 'full:1', shot_id: 'full', ord: 1, start_sec: 0, end_sec: 6, framing: 'CU', angle: 'low', move: 'dolly', action: 'she runs', dialogue: null, refs_json: JSON.stringify([{ kind: 'look', id: 'l1' }]) },
      { id: 'min:1', shot_id: 'min', ord: 1, start_sec: 0, end_sec: 4.5, framing: null, angle: null, move: null, action: 'from override', dialogue: null, refs_json: '[]' },
    ]);
    expect(dump(p)).toBe(snap);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
    expect(() => p.sqlite.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,refs_json) VALUES ('x','full',1,0,1,'','[]')").run()).toThrow(/UNIQUE/);
  } finally {
    p.close();
  }
  const again = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(again.sqlite.prepare('SELECT COUNT(*) AS n FROM shot_cut').get()).toEqual({ n: 3 });
  } finally {
    again.close();
  }
});

it.each([
  ['v2', () => buildV2Db(dir, {} as never)],
  ['v3', () => buildV3Db(dir)],
])('%s fixture: every shot gets exactly one cut', (_n, build) => {
  build();
  const raw = openSqlite(join(dir, 'project.db'));
  const beforeRows = raw.prepare('SELECT * FROM shot ORDER BY id').all() as Record<string, unknown>[];
  raw.close();
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    // Every pre-existing `shot` column value is byte-identical after the migration (A-O30).
    const afterRows = p.sqlite.prepare('SELECT * FROM shot ORDER BY id').all() as Record<string, unknown>[];
    expect(afterRows).toHaveLength(beforeRows.length);
    afterRows.forEach((row, i) => {
      for (const [col, v] of Object.entries(beforeRows[i]!)) expect(row[col], `shot ${String(row['id'])}.${col}`).toEqual(v);
    });
    const shots = (p.sqlite.prepare('SELECT COUNT(*) AS n FROM shot').get() as { n: number }).n;
    expect(shots).toBeGreaterThan(0);
    expect(p.sqlite.prepare('SELECT shot_id, COUNT(*) AS n, MIN(ord) AS o, MIN(start_sec) AS s FROM shot_cut GROUP BY shot_id').all().every((r) => (r as { n: number; o: number; s: number }).n === 1 && (r as { o: number }).o === 1)).toBe(true);
    expect((p.sqlite.prepare('SELECT COUNT(*) AS n FROM shot_cut').get() as { n: number }).n).toBe(shots);
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
