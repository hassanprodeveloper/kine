import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ExtractedScene, ScriptExtractOutput } from '@kine/schema';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import type { EmitInput } from '../events/log';
import type { ProjectTx } from '../project/hooks';
import { extractSubjects, persistSubjects } from './extract-subjects';

const scene = (n: number, over: Partial<ExtractedScene> = {}): ExtractedScene => ({
  number: n,
  slugline: `INT. ROOM ${n} - DAY`,
  summary: null,
  characters: [],
  location: null,
  estDurationSec: null,
  dialogue: [],
  ...over,
});
const subj = (over: Partial<ScriptExtractOutput['subjects'][number]> = {}): ScriptExtractOutput['subjects'][number] => ({
  kind: 'character',
  name: 'Ali',
  role: null,
  ageRange: null,
  look: null,
  personality: null,
  voiceDescription: null,
  firstSceneNumber: 1,
  ...over,
});
const out = (scenes: ExtractedScene[], subjects: ScriptExtractOutput['subjects']): ScriptExtractOutput => ({ scenes, subjects });

describe('extractSubjects (pure)', () => {
  it('flags missing exactly where value is null, ignoring the model missing[] (Q-2-10)', () => {
    const [s] = extractSubjects(out([scene(1)], [subj({ role: 'lead', voiceDescription: null, missing: ['role'] })]));
    expect(s!.fields['role']).toEqual({ value: 'lead', source: 'script', missing: false });
    expect(s!.fields['voiceDescription']).toEqual({ value: null, source: 'script', missing: true });
    expect(Object.keys(s!.fields)).toEqual(['role', 'ageRange', 'look', 'personality', 'voiceDescription']);
  });

  it('matches scene names case-insensitively on the trimmed name; unknown names become name-only subjects (Q-2-11)', () => {
    const r = extractSubjects(
      out(
        [scene(1, { characters: ['ALI', ' Zed '], location: 'The Mill', dialogue: [{ speaker: 'ali', text: 'hi', parenthetical: null }, { speaker: 'Nia', text: 'yo', parenthetical: null }] })],
        [subj({ name: 'Ali', role: 'lead' })],
      ),
    );
    expect(r.map((s) => [s.kind, s.name])).toEqual([['character', 'Ali'], ['character', 'Zed'], ['character', 'Nia'], ['location', 'The Mill']]);
    const zed = r.find((s) => s.name === 'Zed')!;
    expect(Object.values(zed.fields).every((f) => f.value === null && f.missing && f.source === 'script')).toBe(true);
    expect(r[0]!.fields['role']!.value).toBe('lead');
  });

  it('does not duplicate a location subject whose name matches the scene location, and keeps kinds apart', () => {
    const r = extractSubjects(out([scene(1, { location: 'MILL' })], [subj({ kind: 'location', name: 'Mill', look: 'old' })]));
    expect(r).toHaveLength(1);
    expect(r[0]!.fields['look']!.value).toBe('old');
  });
});

describe('persistSubjects', () => {
  let dir: string;
  let db: SqliteDb;
  let tx: ProjectTx;
  let emitted: EmitInput[];
  const ctx = () => ({ now: 1000, emit: (i: EmitInput[]) => void emitted.push(...i) });
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'kine-xsub-'));
    db = openSqlite(join(dir, 'project.db'));
    runMigrations(db, resolve(__dirname, '../../../../migrations/project'));
    tx = { sqlite: db, orm: undefined as never };
    emitted = [];
  });
  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const addScene = (id: string, key: string) => db.prepare('INSERT INTO scene (id, order_key, folder_name) VALUES (?,?,?)').run(id, key, `S-${id}`);

  it('creates subjects on one Elements node, links scenes and the location, inserts dialogue rows in order', () => {
    addScene('s1', 'a');
    addScene('s2', 'b');
    const scenes = [
      scene(1, { characters: ['ALI'], location: 'Mill', dialogue: [{ speaker: 'ALI', text: 'one', parenthetical: '(soft)' }, { speaker: 'Nia', text: 'two', parenthetical: null }] }),
      scene(2, { characters: ['Nia'] }),
    ];
    const o = out(scenes, [subj({ name: 'Ali' })]);
    const norm = extractSubjects(o);
    persistSubjects(tx, ctx(), norm, [{ id: 's1', scene: scenes[0]! }, { id: 's2', scene: scenes[1]! }]);

    expect(db.prepare('SELECT name, kind FROM subject ORDER BY rowid').all()).toEqual([
      { name: 'Ali', kind: 'character' },
      { name: 'Nia', kind: 'character' },
      { name: 'Mill', kind: 'location' },
    ]);
    expect(db.prepare("SELECT COUNT(*) AS c FROM node WHERE type='elements'").get()).toEqual({ c: 1 });
    expect(db.prepare("SELECT COUNT(*) AS c FROM node WHERE type='sheet'").get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM look').get()).toEqual({ c: 3 });
    expect(db.prepare("SELECT COUNT(*) AS c FROM card WHERE kind='sheet'").get()).toEqual({ c: 3 });
    const links = db.prepare('SELECT scene_id, s.name FROM scene_subject l JOIN subject s ON s.id = l.subject_id ORDER BY scene_id, s.name').all();
    expect(links).toEqual([
      { scene_id: 's1', name: 'Ali' },
      { scene_id: 's1', name: 'Mill' },
      { scene_id: 's1', name: 'Nia' },
      { scene_id: 's2', name: 'Nia' },
    ]);
    const loc = db.prepare('SELECT s.name FROM scene sc JOIN subject s ON s.id = sc.location_subject_id WHERE sc.id = ?').get('s1');
    expect(loc).toEqual({ name: 'Mill' });
    expect(db.prepare('SELECT location_subject_id AS l FROM scene WHERE id = ?').get('s2')).toEqual({ l: null });
    const lines = db.prepare('SELECT d.text, d.parenthetical, d.shot_id, s.name, s.kind FROM dialogue_line d JOIN subject s ON s.id = d.speaker_subject_id ORDER BY d.order_key').all();
    expect(lines).toEqual([
      { text: 'one', parenthetical: '(soft)', shot_id: null, name: 'Ali', kind: 'character' },
      { text: 'two', parenthetical: null, shot_id: null, name: 'Nia', kind: 'character' },
    ]);
    const types = emitted.map((e) => e.type);
    expect(types).toContain('subject.upserted');
    expect(types).toContain('look.upserted');
    expect(types).toContain('node.upserted');
    expect(emitted.find((e) => e.type === 'scene.upserted' && e.entityId === 's1')!.data).toEqual({ location_subject_id: expect.any(String) });
  });

  it('puts the one Elements node at x 800, y 150, and a re-run creates nothing twice', () => {
    addScene('s1', 'a');
    const scenes = [scene(1, { characters: ['ALI'], location: 'Mill' })];
    const norm = extractSubjects(out(scenes, [subj({ name: 'Ali' })]));
    persistSubjects(tx, ctx(), norm, [{ id: 's1', scene: scenes[0]! }]);
    persistSubjects(tx, ctx(), norm, [{ id: 's1', scene: scenes[0]! }]);
    const pos = db.prepare("SELECT x, y FROM node WHERE type='elements'").all() as { x: number; y: number }[];
    expect(pos).toEqual([{ x: 800, y: 150 }]);
    expect(db.prepare('SELECT COUNT(*) AS c FROM subject').get()).toEqual({ c: 2 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM look').get()).toEqual({ c: 2 });
  });
});
