// director.sound (V12-T02): the shape on a migrated project db, and no write.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DirectorSoundResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './director-sound';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
const run = (projectId: string | null = 'p') => {
  const open = { root: '/x', db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  const engine = { get: () => projects } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return query.handle(ctx, {}) as ReturnType<typeof DirectorSoundResultSchema.parse>;
};
const plan = (o: object) => JSON.stringify({ ambience: 'a', foley: [], music: { state: 'none', note: '' }, entries: [], silences: [], transitions: [], isTurn: false, ...o });
const addScene = (id: string, sound: string | null) => db.prepare('INSERT INTO scene (id, order_key, folder_name, slugline, sound_json) VALUES (?,?,?,?,?)').run(id, id, id, `INT. ${id}`, sound);
const addShot = (id: string, scene: string) =>
  db.prepare('INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, spec_json) VALUES (?,?,?,?,?,?)').run(id, scene, id, id, 4, JSON.stringify({ subjectAction: 'walks' }));
const setType = (t: string) => db.prepare('UPDATE project SET video_type = ?').run(t);

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  const cols = (db.prepare('PRAGMA table_info(project)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull === 1 && c.dflt_value === null).map((c) => c.name);
  const known: Record<string, string> = { id: "'p'", name: "'n'", title: "'n'", folder_name: "'p'" };
  db.exec(`INSERT INTO project (${cols.join(',')}) VALUES (${cols.map((c) => known[c] ?? "'x'").join(',')})`);
});
afterEach(() => db.close());

describe('director.sound', () => {
  it('is discovered on the project stream with its contract registered', () => {
    expect(discoverQueries().get('director.sound')?.stream).toBe('project');
    expect(querySchemas['director.sound']).toBeDefined();
  });
  it('refuses when no project is open', () => {
    expect(() => run(null)).toThrow(/No film is open/);
  });
  it('reports findings from stored plans and writes nothing', () => {
    setType('short_film');
    addScene('a', plan({ isTurn: true }));
    addShot('s1', 'a');
    addScene('b', null);
    addShot('s2', 'b');
    const before = db.prepare('SELECT total_changes() AS n').get();
    const r = run();
    expect(DirectorSoundResultSchema.parse(r)).toEqual(r);
    expect(r.findings.map((f) => f.code)).toEqual(['action_without_sound', 'few_silences']);
    expect(r.findings[0]).toMatchObject({ sceneId: 'a', shotId: 's1', cutOrd: 1 });
    expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  });
  it('custom yields nothing for sound coverage', () => {
    setType('custom');
    addScene('a', plan({}));
    addShot('s1', 'a');
    expect(run().findings).toEqual([]);
  });
});
