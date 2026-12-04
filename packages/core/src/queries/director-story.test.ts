// director.story (V5-T03): empty without a treatment, reads the stored treatment and the effective profile, no write.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DirectorStoryResultSchema, querySchemas, type Treatment } from '@kine/schema';
import type { EngineContext } from '../modules';
import type { OpenProject } from '../project/service';
import { writeTreatment } from '../treatment/store';
import { discoverQueries } from './registry';
import { query } from './director-story';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
const st = { name: 'n', outline: 'o', reason: 'r' };
const t: Treatment = {
  structures: [st, st, st], chosenIndex: 0, chosenReason: 'c', logline: 'l', subject: 'Sandy', goal: 'Escape', openingQuestion: 'Can Sandy escape?',
  arc: { setup: 'a', turn: 'b', ending: 'c' }, endingAnswer: 'Sandy escapes', benchmark: null, shotList: [],
  beats: [{ kind: 'hook', atSec: 1, text: 'h' }, { kind: 'turn', atSec: 9, text: 't' }, { kind: 'ending', atSec: 20, text: 'e' }],
};

let db: InstanceType<typeof Database>;
let root: string;
const run = (projectId: string | null = 'p') => {
  const open = { root, db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  const engine = { get: () => projects } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return query.handle(ctx, {}) as ReturnType<typeof DirectorStoryResultSchema.parse>;
};
const setProject = (type: string, prefs: unknown) => void db.prepare('UPDATE project SET video_type = ?, preferences_json = ?').run(type, JSON.stringify(prefs));

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kine-story-'));
  db = new Database(':memory:');
  db.exec(SQL);
  const cols = (db.prepare('PRAGMA table_info(project)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull === 1 && c.dflt_value === null).map((c) => c.name);
  const known: Record<string, string> = { id: "'p'", name: "'n'", title: "'n'", folder_name: "'p'" };
  db.exec(`INSERT INTO project (${cols.join(',')}) VALUES (${cols.map((c) => known[c] ?? "'x'").join(',')})`);
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});

describe('director.story', () => {
  it('is discovered on the project stream with its contract registered', () => {
    expect(discoverQueries().get('director.story')?.stream).toBe('project');
    expect(querySchemas['director.story']).toBeDefined();
  });
  it('refuses when no project is open', () => {
    expect(() => run(null)).toThrow(/No film is open/);
  });
  it('is empty without a treatment', () => {
    setProject('short_film', {});
    expect(run()).toEqual({ findings: [] });
  });
  it('reads the stored treatment and writes nothing', () => {
    setProject('short_film', {});
    writeTreatment({ root } as OpenProject, { ...t, subject: 'Sandy and Bo' }, 'user', 1);
    const before = db.prepare('SELECT total_changes() AS n').get();
    const r = run();
    expect(DirectorStoryResultSchema.parse(r)).toEqual(r);
    expect(r.findings.map((f) => f.code)).toEqual(['focus_split']);
    expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  });
  it('honours profile overrides; custom has none', () => {
    writeTreatment({ root } as OpenProject, { ...t, subject: 'Sandy and Bo' }, 'user', 1);
    setProject('short_film', { fields: {}, custom: [], profileOverrides: { checks: [] } });
    expect(run().findings).toEqual([]);
    setProject('custom', {});
    expect(run().findings).toEqual([]);
  });
});
