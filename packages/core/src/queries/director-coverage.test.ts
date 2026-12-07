// director.coverage (V6-T06): the shape, the profile override, and no write.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DirectorCoverageResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './director-coverage';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
const run = (projectId: string | null = 'p') => {
  const open = { root: '/x', db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  const engine = { get: () => projects } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return query.handle(ctx, {}) as ReturnType<typeof DirectorCoverageResultSchema.parse>;
};
const plan = (moves: string[], sig: boolean) =>
  JSON.stringify({ intent: 'i', coverage: moves.map((m) => ({ purpose: 'p', framing: 'wide', camera: { kind: 'move', move: m }, reason: 'r' })), signatureShot: sig ? { index: 0, reason: 'r' } : null, moveVariety: '' });
const addScene = (id: string, p: string) => db.prepare('INSERT INTO scene (id, order_key, folder_name, slugline, plan_json) VALUES (?,?,?,?,?)').run(id, id, id, 'x', p);
const setProject = (type: string, prefs: unknown) => {
  db.prepare('UPDATE project SET video_type = ?, preferences_json = ?').run(type, JSON.stringify(prefs));
};

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  const cols = (db.prepare('PRAGMA table_info(project)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull === 1 && c.dflt_value === null).map((c) => c.name);
  const known: Record<string, string> = { id: "'p'", name: "'n'", title: "'n'", folder_name: "'p'" };
  db.exec(`INSERT INTO project (${cols.join(',')}) VALUES (${cols.map((c) => known[c] ?? "'x'").join(',')})`);
});
afterEach(() => db.close());

describe('director.coverage', () => {
  it('is discovered on the project stream with its contract registered', () => {
    expect(discoverQueries().get('director.coverage')?.stream).toBe('project');
    expect(querySchemas['director.coverage']).toBeDefined();
  });
  it('refuses when no project is open', () => {
    expect(() => run(null)).toThrow(/No film is open/);
  });
  it('returns the shape and writes nothing', () => {
    setProject('short_film', {});
    addScene('a', plan(['orbit', 'tracking'], false));
    const before = db.prepare('SELECT total_changes() AS n').get();
    const r = run();
    expect(DirectorCoverageResultSchema.parse(r)).toEqual(r);
    expect(r).toMatchObject({ distinctMoves: 2, minDistinctMoves: 4 });
    expect(r.warnings.map((w) => w.code)).toEqual(['few_moves', 'no_hero']);
    expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  });
  it('returns one no_hero per sequence that lacks a signature shot', () => {
    setProject('short_film', { fields: {}, custom: [], profileOverrides: { pacing: { minDistinctMoves: 1 } } });
    db.prepare("INSERT INTO sequence (id, project_id, ord, title) VALUES ('B','p',1,'B'), ('C','p',2,'C')").run();
    addScene('a', plan(['orbit'], false));
    addScene('b', plan(['orbit'], true));
    addScene('c', plan(['orbit'], false));
    db.prepare("UPDATE scene SET sequence_id = 'B' WHERE id = 'b'").run();
    db.prepare("UPDATE scene SET sequence_id = 'C' WHERE id = 'c'").run();
    expect(run().warnings.map((w) => [w.code, w.sequenceId])).toEqual([['no_hero', 'implicit_sequence'], ['no_hero', 'C']]);
  });
  it('an override clears few_moves; custom has no warnings', () => {
    addScene('a', plan(['orbit'], true));
    setProject('short_film', { fields: {}, custom: [], profileOverrides: { pacing: { minDistinctMoves: 1 } } });
    expect(run().warnings).toEqual([]);
    setProject('custom', {});
    expect(run()).toMatchObject({ minDistinctMoves: null, warnings: [] });
  });
});
