import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { readTimeline } from './read';

function seed() {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE scene (id TEXT PRIMARY KEY, order_key TEXT, sound_json TEXT);
    CREATE TABLE shot (id TEXT PRIMARY KEY, scene_id TEXT, order_key TEXT, duration_sec REAL, spec_json TEXT, prompt_override TEXT);
    CREATE TABLE shot_cut (id TEXT PRIMARY KEY, shot_id TEXT, ord INTEGER, start_sec REAL, end_sec REAL, framing TEXT, angle TEXT, move TEXT, action TEXT, dialogue TEXT, refs_json TEXT)`);
  db.prepare("INSERT INTO scene VALUES ('s2','b',NULL),('s1','a',?)").run(JSON.stringify({ ambience: 'a', foley: [], music: { state: 'none', note: '' }, entries: [{ shotId: 'x', cutOrd: 1, sound: 'door' }], silences: [], transitions: [], isTurn: false }));
  db.prepare("INSERT INTO shot VALUES ('x','s1','a',4,'{}',NULL),('y','s1','b',6,'{}',NULL),('z','s2','a',5,'{}',NULL)").run();
  const ins = db.prepare("INSERT INTO shot_cut VALUES (?,?,?,?,?,NULL,NULL,NULL,'act',?,'[]')");
  ins.run('y:1', 'y', 1, 0, 2, 'Hi');
  ins.run('y:2', 'y', 2, 2, 6, null);
  return db;
}

it('reads the film in order; a shot without rows gets one backfilled cut', () => {
  const tl = readTimeline(seed(), {});
  expect(tl.items.filter((i) => i.kind === 'cut').map((c) => [c.sceneId, c.shotId, c.cutOrd, c.start, c.end])).toEqual([
    ['s1', 'x', 1, 0, 4], ['s1', 'y', 1, 4, 6], ['s1', 'y', 2, 6, 10], ['s2', 'z', 1, 10, 15],
  ]);
  expect(tl.items.some((i) => i.kind === 'subtitle' && i.text === 'Hi')).toBe(true);
  expect(tl.items.some((i) => i.kind === 'cue' && i.text === 'door')).toBe(true);
});

it('sceneId restarts the clock at 0', () => {
  const tl = readTimeline(seed(), { sceneId: 's2' });
  expect(tl.items.filter((i) => i.kind === 'cut').map((c) => [c.start, c.end])).toEqual([[0, 5]]);
  expect(tl.durationSec).toBe(5);
});
