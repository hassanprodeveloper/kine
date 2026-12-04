// director.pacing (V12-T04): registered, merges timeline findings, scene filter.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './director-pacing';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
const run = (payload: { sceneId?: string } = {}, projectId: string | null = 'p') => {
  const open = { root: '/x', db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  const engine = { get: () => projects } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return (query.handle(ctx, payload) as { findings: { code: string; sceneId: string | null }[] }).findings;
};

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  const cols = (db.prepare('PRAGMA table_info(project)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull === 1 && c.dflt_value === null).map((c) => c.name);
  const known: Record<string, string> = { id: "'p'", name: "'n'", title: "'n'", folder_name: "'p'" };
  db.exec(`INSERT INTO project (${cols.join(',')}) VALUES (${cols.map((c) => known[c] ?? "'x'").join(',')})`);
  db.prepare('UPDATE project SET video_type = ?, preferences_json = ?').run('custom', '{}');
});
afterEach(() => db.close());

describe('director.pacing', () => {
  it('is discovered with its contract', () => {
    expect(discoverQueries().get('director.pacing')?.stream).toBe('project');
    expect(querySchemas['director.pacing']).toBeDefined();
  });
  it('refuses when no project is open', () => expect(() => run({}, null)).toThrow(/No film is open/));
  it('returns no findings for an empty film', () => expect(run()).toEqual([]));
  const seed = () => {
    const sound = JSON.stringify({ ambience: 'a', foley: [], music: { state: 'none', note: '' }, entries: [{ shotId: 'x1', cutOrd: 9, sound: 'door' }], silences: [], transitions: [], isTurn: false });
    db.prepare('INSERT INTO scene (id, order_key, folder_name, slugline, sound_json) VALUES (?,?,?,?,?)').run('a', 'a', 'a', 'x', sound);
    db.prepare('INSERT INTO scene (id, order_key, folder_name, slugline) VALUES (?,?,?,?)').run('b', 'b', 'b', 'x');
    for (const [sc, sh] of [['a', 'x1'], ['b', 'y1']] as const) {
      db.prepare("INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, spec_json) VALUES (?,?,?,?,4,'{}')").run(sh, sc, 'a', sh);
      db.prepare("INSERT INTO shot_cut (id, shot_id, ord, start_sec, end_sec, action, dialogue, refs_json) VALUES (?,?,1,0,0.8,'act','Hi','[]')").run(`${sh}:1`, sh);
    }
  };
  it('merges pacing and timeline findings; sceneId limits them', () => {
    seed();
    const all = run().map((f) => `${f.code}:${f.sceneId}`);
    expect(all).toContain('subtitle_hold:a');
    expect(all).toContain('subtitle_hold:b');
    expect(all).toContain('cue_orphan:a');
    expect(run({ sceneId: 'b' }).every((f) => f.sceneId === 'b')).toBe(true);
  });
  it('custom runs the universal checks; a profile override removes subtitle_hold', () => {
    seed();
    db.prepare('UPDATE project SET video_type = ?, preferences_json = ?').run('short_film', JSON.stringify({ fields: {}, custom: [], profileOverrides: { pacing: { minSubtitleHoldSec: 0.5 } } }));
    expect(run().map((f) => f.code)).not.toContain('subtitle_hold');
  });
});
