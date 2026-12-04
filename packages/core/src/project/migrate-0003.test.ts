import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb } from './db';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { buildV3Db, REAL_PROJECT_MIGRATIONS, V3_TABLES } from './__fixtures__/v3-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0003-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Row = Record<string, unknown>;
const all = (db: SqliteDb, sql: string): Row[] => db.prepare(sql).all() as Row[];
const keys = (db: SqliteDb, table: string): string[] =>
  all(db, `SELECT ${V3_TABLES[table]!.join(" || '/' || ")} AS k FROM ${table} ORDER BY k`).map((r) => String(r.k));

function snapshotKeys(file: string): Record<string, string[]> {
  const db = openSqlite(file);
  try {
    return Object.fromEntries(Object.keys(V3_TABLES).map((t) => [t, keys(db, t)]));
  } finally {
    db.close();
  }
}

it('migration 0003 from a seeded v3 database keeps every row and adds Studio storage', () => {
  const file = buildV3Db(dir);
  const before = snapshotKeys(file);
  for (const t of Object.keys(V3_TABLES)) expect(before[t]!.length, t).toBeGreaterThan(0);
  expect(before.card).toHaveLength(4);

  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  const db = p.sqlite;
  try {
    expect(all(db, 'SELECT * FROM __drizzle_migrations')).toHaveLength(20);
    expect(p.schemaVersion).toBe(20);
    expect(all(db, 'SELECT schema_version AS v FROM project')).toEqual([{ v: 20 }]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
    for (const t of Object.keys(V3_TABLES)) expect(keys(db, t), t).toEqual(before[t]);

    expect(all(db, 'SELECT id, favorite FROM take ORDER BY id').every((r) => r.favorite === 0)).toBe(true);

    const ins = (id: string, kind: string): unknown =>
      db.prepare("INSERT INTO card (id,node_id,kind) VALUES (?,'n-sheet',?)").run(id, kind);
    expect(() => ins('x-studio', 'studio')).not.toThrow();
    expect(() => ins('x-bad', 'bogus')).toThrow(/CHECK/);

    const idx = all(db, "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='card'").map((r) => r.name);
    for (const n of ['card_kind_shot_uq', 'card_kind_look_uq', 'card_node_idx', 'card_shot_idx', 'card_look_idx']) {
      expect(idx).toContain(n);
    }
    const sIdx = all(db, "SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'studio_submission%'").map((r) => r.name);
    expect(sIdx).toEqual(expect.arrayContaining(['studio_submission_created_idx', 'studio_submission_modality_created_idx']));
    expect(all(db, "SELECT sql FROM sqlite_master WHERE name='take_favorite_idx'")[0]!.sql).toMatch(/WHERE .*favorite.* = 1/);

    // studio_submission: defaults, CHECKs, unique card_id
    const sub = (id: string, card: string, modality = 'image', state = 'pending'): unknown =>
      db
        .prepare("INSERT INTO studio_submission (id,card_id,modality,model_id,user_prompt,refine_state,options_json,created_at) VALUES (?,?,?,'m','p',?,'{}',1)")
        .run(id, card, modality, state);
    expect(() => sub('s1', 'x-studio')).not.toThrow();
    expect(() => sub('s2', 'x-studio')).toThrow(/UNIQUE/);
    expect(() => sub('s3', 'c-sheet', 'audio')).toThrow(/CHECK/);
    expect(() => sub('s4', 'c-sheet', 'video', 'nope')).toThrow(/CHECK/);
    expect(all(db, "SELECT refine, attachments_json AS a FROM studio_submission WHERE id='s1'")).toEqual([{ refine: 0, a: '[]' }]);
    expect(db.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
  expect(existsSync(join(dir, 'project.db.bak-v3'))).toBe(true);
  expect(snapshotKeys(join(dir, 'project.db.bak-v3'))).toEqual(before);
});

it('contains exactly one DROP TABLE and it drops card', () => {
  const f = readdirSync(REAL_PROJECT_MIGRATIONS).find((n) => n.startsWith('0003_') && n.endsWith('.sql'))!;
  const drops = readFileSync(join(REAL_PROJECT_MIGRATIONS, f), 'utf8').match(/DROP TABLE[^;]*/g);
  expect(drops).toEqual(['DROP TABLE `card`']);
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
