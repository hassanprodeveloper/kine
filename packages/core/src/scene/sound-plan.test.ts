import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import type { SoundPlan } from '@kine/schema';
import { readSoundPlan, writeSoundPlan } from './sound-plan';

const plan: SoundPlan = { ambience: 'Wind', foley: [], music: { state: 'none', note: '' }, entries: [], silences: [], transitions: [], isTurn: true };

it('writes and reads back; null when unset, unknown, or invalid (and invalid is not rewritten)', () => {
  const db = new Database(':memory:');
  db.exec('CREATE TABLE scene (id TEXT PRIMARY KEY, sound_json TEXT)');
  db.prepare('INSERT INTO scene VALUES (?, NULL)').run('s1');
  db.prepare("INSERT INTO scene VALUES ('bad', '{\"x\":1}')").run();
  db.prepare("INSERT INTO scene VALUES ('junk', 'not json')").run();
  expect(readSoundPlan(db, 's1')).toBeNull();
  expect(readSoundPlan(db, 'zzz')).toBeNull();
  writeSoundPlan({ sqlite: db }, 's1', plan);
  expect(readSoundPlan(db, 's1')).toEqual(plan);
  expect(readSoundPlan(db, 'bad')).toBeNull();
  expect(readSoundPlan(db, 'junk')).toBeNull();
  expect(db.prepare("SELECT sound_json AS j FROM scene WHERE id = 'bad'").get()).toEqual({ j: '{"x":1}' });
});
