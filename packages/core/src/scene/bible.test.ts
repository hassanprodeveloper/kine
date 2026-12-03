import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import type { SceneBible } from '@kine/schema';
import { readBible, sceneConstantsBlock } from './bible';

const full: SceneBible = {
  place: 'Kitchen of the farmhouse',
  time: 'Night',
  weather: 'Heavy rain',
  light: 'Warm lamp, blue window',
  present: [{ subjectId: 'a', name: 'Ana' }, { subjectId: null, name: 'Old man' }],
  carriesOver: ['Cold coffee on the table', 'Ana wears a wet coat'],
};

it('golden: full bible', () => {
  expect(sceneConstantsBlock(full)).toBe(
    ['Scene constants:', 'Place: Kitchen of the farmhouse', 'Time: Night', 'Weather: Heavy rain', 'Light: Warm lamp, blue window', 'Present: Ana, Old man', 'Carries over: Cold coffee on the table; Ana wears a wet coat'].join('\n'),
  );
});
it('golden: empty present and carriesOver lines are omitted', () => {
  expect(sceneConstantsBlock({ ...full, present: [], carriesOver: [] })).toBe(['Scene constants:', 'Place: Kitchen of the farmhouse', 'Time: Night', 'Weather: Heavy rain', 'Light: Warm lamp, blue window'].join('\n'));
  expect(sceneConstantsBlock({ ...full, present: [] })).not.toContain('Present:');
  expect(sceneConstantsBlock({ ...full, carriesOver: [] })).not.toContain('Carries over:');
});
it('same bible gives byte-identical text', () => expect(sceneConstantsBlock({ ...full })).toBe(sceneConstantsBlock(structuredClone(full))));

it('readBible parses the column, null when unset or unknown', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE scene (id TEXT PRIMARY KEY, bible_json TEXT)');
  db.prepare('INSERT INTO scene VALUES (?, ?)').run('s1', JSON.stringify(full));
  db.prepare('INSERT INTO scene VALUES (?, NULL)').run('s2');
  expect(readBible(db, 's1')).toEqual(full);
  expect(readBible(db, 's2')).toBeNull();
  expect(readBible(db, 'nope')).toBeNull();
});
