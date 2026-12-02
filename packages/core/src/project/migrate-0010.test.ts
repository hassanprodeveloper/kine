// Migration 0010 (S21-T02, DL-100 (1)): scoped lesson columns, `retired` status, `llm_run.lessons_json`; old rows kept.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0010-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('a v9 project migrates with its lesson rows kept (scope film, counts 0) and accepts retired', () => {
  const v9 = join(dir, 'migrations-v9');
  mkdirSync(join(v9, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.slice(0, 10);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v9, `${e.tag}.sql`));
  writeFileSync(join(v9, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));
  const db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, v9);
  db.exec(`INSERT INTO lesson (id,take_id,text,status) VALUES ('l1',NULL,'Keep the coat red.','approved'), ('l2',NULL,'Avoid text.','proposed')`);
  db.close();

  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const rows = p.sqlite.prepare('SELECT * FROM lesson ORDER BY id').all() as Record<string, unknown>[];
    expect(rows.map((r) => [r.id, r.text, r.status, r.scope_kind, r.scope_id, r.evidence_count, r.applied_count, r.regress_count, r.last_applied_at]))
      .toEqual([['l1', 'Keep the coat red.', 'approved', 'film', null, 0, 0, 0, null], ['l2', 'Avoid text.', 'proposed', 'film', null, 0, 0, 0, null]]);
    const up = (st: string) => p.sqlite.prepare('UPDATE lesson SET status = ? WHERE id = ?').run(st, 'l1');
    expect(() => up('retired')).not.toThrow();
    expect(() => up('bogus')).toThrow();
    expect(() => p.sqlite.prepare("UPDATE lesson SET scope_kind = 'project' WHERE id = 'l1'").run()).toThrow();
    expect(() => p.sqlite.prepare("UPDATE lesson SET category = 'bogus' WHERE id = 'l1'").run()).toThrow();
    p.sqlite.prepare("INSERT INTO llm_run (id,step,backend,status,started_at,lessons_json) VALUES ('r1','s','b','done',1,'[\"l1\"]')").run();
    expect((p.sqlite.prepare("SELECT lessons_json FROM llm_run WHERE id='r1'").get() as { lessons_json: string }).lessons_json).toBe('["l1"]');
    expect(p.sqlite.pragma('foreign_key_check')).toEqual([]);
  } finally {
    p.close();
  }
});
