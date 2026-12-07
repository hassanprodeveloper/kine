// scene plan reads (V6-T02): readPlan and readPlanStage on a bare scene table.
import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import { readPlan, readPlanStage } from './plan';

const plan = { intent: 'x', coverage: [{ purpose: 'p', framing: 'wide', camera: { kind: 'static' }, reason: 'r' }], signatureShot: null, moveVariety: '' };

describe('readPlan', () => {
  const db = new Database(':memory:');
  db.exec("CREATE TABLE scene (id TEXT PRIMARY KEY, plan_json TEXT); CREATE TABLE stage_record (subject_type TEXT, subject_id TEXT, stage TEXT, status TEXT)");
  db.prepare('INSERT INTO scene VALUES (?, ?)').run('a', JSON.stringify(plan));
  db.prepare('INSERT INTO scene VALUES (?, NULL)').run('b');
  db.prepare("INSERT INTO stage_record VALUES ('scene','a','plan','confirmed')").run();
  it('returns the parsed plan, null when unset or unknown', () => {
    expect(readPlan(db as never, 'a')).toEqual(plan);
    expect(readPlan(db as never, 'b')).toBeNull();
    expect(readPlan(db as never, 'zz')).toBeNull();
  });
  it('returns the stage status or null', () => {
    expect(readPlanStage(db as never, 'a')).toBe('confirmed');
    expect(readPlanStage(db as never, 'b')).toBeNull();
  });
});
