import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { DEFAULT_BRAIN } from '../registry';
import { readBrain, writeBrain } from './film-brain';

function db() {
  const d = new Database(':memory:');
  d.exec("CREATE TABLE project (id TEXT, brain_json TEXT NOT NULL DEFAULT '{}'); INSERT INTO project (id) VALUES ('p')");
  return d;
}

it('defaults on {} and on an invalid value', () => {
  const d = db();
  expect(readBrain(d)).toEqual(DEFAULT_BRAIN);
  d.prepare('UPDATE project SET brain_json = ?').run('{"model":1}');
  expect(readBrain(d)).toEqual(DEFAULT_BRAIN);
});
it('round-trips a written brain', () => {
  const d = db();
  const b = { backend: 'x', model: 'm', effort: 'high' };
  writeBrain({ sqlite: d } as never, b);
  expect(readBrain(d)).toEqual(b);
});
