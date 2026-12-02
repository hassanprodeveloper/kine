// film.guide (S18-T04): state and null fields.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FilmGuideResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { writeGuideIn } from '../film/guide';
import type { ProjectTx } from '../project/hooks';
import { discoverQueries } from './registry';
import { query } from './film-guide';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
let root: string;
const run = (projectId: string | null = 'p') => {
  const open = { root, db: { sqlite: db } };
  const engine = { get: () => ({ current: (id: string) => (id === 'p' ? open : undefined) }) } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return FilmGuideResultSchema.parse(query.handle(ctx, {}));
};
const write = (md: string, source: 'template' | 'llm' | 'user'): void => void writeGuideIn({ sqlite: db } as unknown as ProjectTx, root, md, source, 1);
const startRun = (step: string, status: string): void =>
  void db.prepare('INSERT INTO llm_run (id, step, backend, status, started_at) VALUES (?,?,?,?,?)').run(`r${Math.random()}`, step, 'b', status, 1);

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  root = mkdtempSync(join(tmpdir(), 'kine-fg-'));
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});

describe('film.guide', () => {
  it('is discovered on the project stream with its contract registered', () => {
    expect(discoverQueries().get('film.guide')?.stream).toBe('project');
    expect(querySchemas['film.guide']).toBeDefined();
  });
  it('refuses when no film is open', () => {
    expect(() => run(null)).toThrow(/No film is open/);
  });
  it('returns null fields for a film without a guide', () => {
    expect(run()).toEqual({ markdown: null, rev: null, source: null, state: null });
  });
  it('is basic for a template guide', () => {
    write('T', 'template');
    expect(run()).toEqual({ markdown: 'T', rev: 1, source: 'template', state: 'basic' });
  });
  it('is ready for an llm or user guide', () => {
    write('T', 'template');
    write('L', 'llm');
    expect(run()).toMatchObject({ rev: 2, source: 'llm', state: 'ready' });
    write('U', 'user');
    expect(run()).toMatchObject({ markdown: 'U', rev: 3, source: 'user', state: 'ready' });
  });
  it('is writing while a film.writeGuide run is running, and only that step', () => {
    write('T', 'template');
    startRun('film.other', 'running');
    startRun('film.writeGuide', 'succeeded');
    expect(run().state).toBe('basic');
    startRun('film.writeGuide', 'running');
    expect(run()).toMatchObject({ source: 'template', state: 'writing' });
  });
});
