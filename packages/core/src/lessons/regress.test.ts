// DL-100 (5): a lesson that was given to a run and did not stop the same kind of issue counts a regression; two retire it.
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { lessonsFor } from './lessons-for';
import { recordRegressions } from './regress';

let db: Database.Database;
const lesson = (id: string, category: string, status = 'approved'): void =>
  void db.prepare("INSERT INTO lesson (id, text, status, category, scope_kind, evidence_count, regress_count, updated_at) VALUES (?,?,?,?,'film',1,0,1)").run(id, `t ${id}`, status, category);
const take = (id: string, runId: string | null): void =>
  void db.prepare('INSERT INTO take (id, request_json) VALUES (?,?)').run(id, JSON.stringify(runId === null ? {} : { revise: { runId } }));
const run = (id: string, lessons: string[] | null): void =>
  void db.prepare('INSERT INTO llm_run (id, lessons_json) VALUES (?,?)').run(id, lessons === null ? null : JSON.stringify(lessons));
const state = (id: string) => db.prepare('SELECT status, regress_count AS n FROM lesson WHERE id = ?').get(id);
const key = { filmId: 'f', subjectIds: [], lookIds: [], modelId: null, cardKind: 'studio' };

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE lesson (id TEXT PRIMARY KEY, text TEXT, status TEXT, category TEXT, scope_kind TEXT, scope_id TEXT, model_id TEXT, card_kind TEXT, evidence_count INTEGER, regress_count INTEGER, updated_at INTEGER);
    CREATE TABLE take (id TEXT PRIMARY KEY, request_json TEXT);
    CREATE TABLE llm_run (id TEXT PRIMARY KEY, lessons_json TEXT)`);
  lesson('L1', 'composition');
  run('R1', ['L1']);
  take('T1', 'R1');
});

describe('recordRegressions', () => {
  it('counts a same-category issue on a take whose run had the lesson', () => {
    expect(recordRegressions(db, 'T1', ['composition'], 10)).toEqual([]);
    expect(state('L1')).toEqual({ status: 'approved', n: 1 });
  });
  it('does not count another category', () => {
    recordRegressions(db, 'T1', ['camera_motion'], 10);
    expect(state('L1')).toEqual({ status: 'approved', n: 0 });
  });
  it('counts a lesson once per call even for two issues of its category', () => {
    recordRegressions(db, 'T1', ['composition', 'composition'], 10);
    expect(state('L1')).toEqual({ status: 'approved', n: 1 });
  });
  it('does nothing for a take without a run or a run without lessons', () => {
    take('T2', null); take('T3', 'R3'); run('R3', null);
    expect(recordRegressions(db, 'T2', ['composition'], 10)).toEqual([]);
    expect(recordRegressions(db, 'T3', ['composition'], 10)).toEqual([]);
    expect(state('L1')).toEqual({ status: 'approved', n: 0 });
  });
  it('two regressions retire the lesson and a retired lesson is no longer retrieved', () => {
    recordRegressions(db, 'T1', ['composition'], 10);
    expect(lessonsFor(db, key).map((l) => l.id)).toEqual(['L1']);
    expect(recordRegressions(db, 'T1', ['composition'], 11)).toEqual(['L1']);
    expect(state('L1')).toEqual({ status: 'retired', n: 2 });
    expect(lessonsFor(db, key)).toEqual([]);
  });
  it('leaves a lesson that is not approved alone', () => {
    lesson('L2', 'composition', 'retired');
    db.prepare("UPDATE llm_run SET lessons_json = '[\"L1\",\"L2\"]' WHERE id = 'R1'").run();
    recordRegressions(db, 'T1', ['composition'], 10);
    expect(state('L2')).toEqual({ status: 'retired', n: 0 });
  });

  it('reports every change, a retirement with status retired', () => {
    const seen: [string, unknown][] = [];
    recordRegressions(db, 'T1', ['composition'], 10, (id, p) => seen.push([id, p]));
    recordRegressions(db, 'T1', ['composition'], 11, (id, p) => seen.push([id, p]));
    expect(seen).toEqual([['L1', { regress_count: 1, updated_at: 10 }], ['L1', { status: 'retired', regress_count: 2, updated_at: 11 }]]);
  });
});
