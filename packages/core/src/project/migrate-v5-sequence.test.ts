// Migration 0023 (V5-T01, SQ-01): `sequence` table + `scene.sequence_id`; a pre-V5 film keeps every row and gets one implicit sequence.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0023-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A film at migration 0022 with `n` scenes (the first `approved` of them approved), one shot each. */
function seed0022(n: number, approved: number, withProject = true): void {
  const old = join(dir, 'migrations-v22');
  mkdirSync(join(old, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 23);
  expect(cut.at(-1)!.tag).toBe('0022_take_end_state');
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
  writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, old);
  if (withProject) db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','My Film','p',22,1,1)").run();
  for (let i = 0; i < n; i++) {
    db.prepare('INSERT INTO scene (id,order_key,folder_name,slugline,approved_at,bible_json,sound_json) VALUES (?,?,?,?,?,?,?)').run(`s${i}`, `a${i}`, `S00${i}_x`, `INT. ${i}`, i < approved ? 5 : null, '{"b":1}', '{"s":1}');
    db.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run(`h${i}`, `s${i}`, 'a', `h${i}`, '{}');
  }
  db.close();
}

const dump = (sqlite: { prepare(s: string): { all(): Record<string, unknown>[] } }) => {
  const scenes = sqlite.prepare('SELECT * FROM scene ORDER BY id').all().map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'sequence_id')));
  return JSON.stringify([scenes, sqlite.prepare('SELECT * FROM shot ORDER BY id').all()]);
};

describe('migration 0023 sequence', () => {
  it('points every scene at implicit_sequence, leaves scenes and shots unchanged, FK check clean, status draft', () => {
    seed0022(3, 1);
    const before = openSqlite(join(dir, 'project.db'));
    const snap = dump(before);
    before.close();
    const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
    try {
      expect(p.sqlite.prepare('SELECT DISTINCT sequence_id AS q FROM scene').all()).toEqual([{ q: 'implicit_sequence' }]);
      expect(dump(p.sqlite)).toBe(snap);
      expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
      expect(p.sqlite.prepare('SELECT * FROM sequence').all()).toEqual([
        { id: 'implicit_sequence', project_id: 'p', ord: 0, title: 'My Film', act_label: null, summary: '', status: 'draft' },
      ]);
    } finally {
      p.close();
    }
  });

  it('is approved when there is at least one scene and all are approved', () => {
    seed0022(2, 2);
    const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
    try {
      expect(p.sqlite.prepare('SELECT status FROM sequence').all()).toEqual([{ status: 'approved' }]);
    } finally {
      p.close();
    }
  });

  it('a film with no scenes is draft; one with no project row gets empty project_id and title', () => {
    seed0022(0, 0, false);
    const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
    try {
      expect(p.sqlite.prepare('SELECT project_id, title, status FROM sequence').all()).toEqual([{ project_id: '', title: '', status: 'draft' }]);
    } finally {
      p.close();
    }
  });

  it('a fresh project has the implicit row; a scene inserted without sequence_id joins it', () => {
    const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
    try {
      expect(p.sqlite.prepare('SELECT id, ord, status FROM sequence').all()).toEqual([{ id: 'implicit_sequence', ord: 0, status: 'draft' }]);
      p.sqlite.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a','S1')").run();
      expect(p.sqlite.prepare('SELECT sequence_id AS q FROM scene').get()).toEqual({ q: 'implicit_sequence' });
    } finally {
      p.close();
    }
  });
});
