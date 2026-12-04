import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openProjectDb } from './db';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { buildV2Db, CHILD_TABLES, REAL_PROJECT_MIGRATIONS, type ScriptVariant } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0002-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Row = Record<string, unknown>;
const all = (db: SqliteDb, sql: string): Row[] => db.prepare(sql).all() as Row[];
const keys = (db: SqliteDb, table: string): string[] =>
  all(db, `SELECT ${CHILD_TABLES[table]!.join(" || '/' || ")} AS k FROM ${table} ORDER BY k`).map((r) => String(r.k));

function snapshotKeys(file: string): Record<string, string[]> {
  const db = openSqlite(file);
  try {
    return Object.fromEntries(Object.keys(CHILD_TABLES).map((t) => [t, keys(db, t)]));
  } finally {
    db.close();
  }
}

describe.each([
  ['locked', 'sv2'],
  ['approved', 'sv1'],
  ['none', null],
] as [ScriptVariant, string | null][])('migration 0002 from a seeded v2 database (script %s)', (script, expectedVersion) => {
  it('migrates through the production open path and keeps every child row', () => {
    const file = buildV2Db(dir, { script });
    const before = snapshotKeys(file);
    for (const t of Object.keys(CHILD_TABLES)) expect(before[t]!.length, t).toBeGreaterThan(0);

    const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
    const db = p.sqlite;
    try {
      expect(all(db, 'SELECT * FROM __drizzle_migrations')).toHaveLength(22);
      expect(p.schemaVersion).toBe(22);
      expect(all(db, 'SELECT schema_version AS v FROM project')).toEqual([{ v: 22 }]);
      expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
      expect(db.pragma('foreign_key_check')).toEqual([]);

      // every child table keeps its rows (counts and ids)
      for (const t of Object.keys(CHILD_TABLES)) expect(keys(db, t), t).toEqual(before[t]);

      // CHECK: style and shot are gone, studio/film/editor exist
      const ins = (type: string): unknown =>
        db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES (?,?,'root',?,'ready',1,1)").run(`x-${type}`, type, `k-${type}`);
      expect(() => ins('style')).toThrow(/CHECK/);
      expect(() => ins('shot')).toThrow(/CHECK/);
      for (const ok of ['studio', 'film', 'editor']) expect(() => ins(ok)).not.toThrow();

      // sub-canvas and Style rows are gone; cards of scene A point at A's Shots node
      expect(all(db, "SELECT id FROM node WHERE canvas LIKE 'scene:%' OR type IN ('style','shot')")).toEqual([]);
      expect(all(db, "SELECT id, node_id FROM card WHERE id IN ('c1','c2') ORDER BY id")).toEqual([
        { id: 'c1', node_id: 'n-shotsA' },
        { id: 'c2', node_id: 'n-shotsA' },
      ]);
      expect(all(db, "SELECT node_id FROM card WHERE id = 'c-sheet'")).toEqual([{ node_id: 'n-sheet0' }]);

      // indexes recreated
      const idx = all(db, "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='node'").map((r) => r.name);
      expect(idx).toContain('node_idem_key_unique');
      expect(idx).toContain('node_canvas_idx');

      // positions: moved script and the moved sheet keep theirs; defaults move to the W8 columns
      const pos = Object.fromEntries(all(db, "SELECT id, x, y FROM node WHERE id LIKE 'n-%'").map((r) => [r.id, [r.x, r.y]]));
      expect(pos['n-script']).toEqual([50, 60]);
      expect(pos['n-scenes']).toEqual([1160, 0]);
      expect(pos['n-sheet0']).toEqual([800, 150]);
      expect(pos['n-sheet1']).toEqual([800, 484]);
      expect(pos['n-sheet-moved']).toEqual([700, -100]);
      expect(pos['n-shotsA']).toEqual([1640, 0]);
      expect(pos['n-shotsB']).toEqual([1640, 382]);

      // scene.script_version_id, approved_at, look freeze
      expect(all(db, 'SELECT id, script_version_id AS v FROM scene ORDER BY id')).toEqual(
        ['A', 'B', 'C'].map((id) => ({ id, v: expectedVersion })),
      );
      expect(all(db, 'SELECT id, approved_at AS a FROM scene ORDER BY id')).toEqual([
        { id: 'A', a: 5000 },
        { id: 'B', a: 6000 },
        { id: 'C', a: null },
      ]);
      expect(all(db, 'SELECT scene_id, subject_id, look_id FROM scene_subject ORDER BY scene_id, subject_id')).toEqual([
        { scene_id: 'A', subject_id: 'u1', look_id: 'look-2' },
        { scene_id: 'A', subject_id: 'u2', look_id: null },
        { scene_id: 'C', subject_id: 'u3', look_id: null },
      ]);
      expect(all(db, 'SELECT text FROM scene WHERE text IS NOT NULL')).toEqual([]);
    } finally {
      p.close();
    }
    expect(existsSync(join(dir, 'project.db.bak-v2'))).toBe(true);
    // the backup is the pre-migration file
    expect(snapshotKeys(join(dir, 'project.db.bak-v2'))).toEqual(before);
  });
});

it('moves a Script node at the old default (0,0) to (380,0)', () => {
  buildV2Db(dir, { script: 'locked', scriptAt: { x: 0, y: 0 } });
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(all(p.sqlite, "SELECT x, y FROM node WHERE id = 'n-script'")).toEqual([{ x: 380, y: 0 }]);
  } finally {
    p.close();
  }
});

it('contains exactly one DROP TABLE and it drops node', () => {
  const f = readdirSync(REAL_PROJECT_MIGRATIONS).find((n) => n.startsWith('0002_') && n.endsWith('.sql'))!;
  const drops = readFileSync(join(REAL_PROJECT_MIGRATIONS, f), 'utf8').match(/DROP TABLE[^;]*/g);
  expect(drops).toEqual(['DROP TABLE `node`']);
});

const REAL = join(homedir(), 'Projects', 'kine-db', 'my-first-film', 'project.db');
it.skipIf(!existsSync(REAL))('migrates a temp COPY of the real project and the foreign key check is clean', () => {
  copyFileSync(REAL, join(dir, 'project.db'));
  if (existsSync(`${REAL}-wal`)) copyFileSync(`${REAL}-wal`, join(dir, 'project.db-wal'));
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
