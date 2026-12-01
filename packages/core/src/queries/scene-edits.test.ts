// scene.edits (S4-T06, A-34): the stored Edit with Claude exchanges of one scene, oldest first.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SceneEditsResultSchema, querySchemas } from '@kine/schema';
import type { EngineContext } from '../modules';
import { discoverQueries } from './registry';
import { query } from './scene-edits';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', ''))
  .join('\n');

let db: InstanceType<typeof Database>;
const run = (sceneId: string, projectId: string | null = 'p') => {
  const open = { root: '/x', db: { sqlite: db } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined) };
  const engine = { get: () => projects } as unknown as EngineContext;
  const ctx = { client: { id: 'c', permissions: [] }, now: 7, engine, ...(projectId === null ? {} : { projectId }) } as Parameters<typeof query.handle>[0];
  return query.handle(ctx, { sceneId }) as ReturnType<typeof SceneEditsResultSchema.parse>;
};
const put = (sceneId: string, editId: string, over: Record<string, unknown> = {}): void => {
  db.prepare('INSERT INTO kv (key, value_json) VALUES (?, ?)').run(
    `scene_edit:${sceneId}:${editId}`,
    JSON.stringify({ request: `req ${editId}`, reply: `rep ${editId}`, before: {}, after: {}, changed: ['summary'], at: 1, undoneAt: null, runId: null, ...over }),
  );
};

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
});
afterEach(() => db.close());

describe('scene.edits', () => {
  it('is discovered by convention, on the project stream, with its contract registered', () => {
    expect(discoverQueries().get('scene.edits')?.stream).toBe('project');
    expect(querySchemas['scene.edits']).toBeDefined();
  });
  it('refuses when no project is open', () => {
    expect(() => run('s1', null)).toThrow(/project is not open/);
  });
  it('lists only this scene\'s exchanges, oldest first, with the undone flag', () => {
    put('s1', 'e2', { changed: ['slugline', 'location'], undoneAt: 9 });
    put('s1', 'e1');
    put('s10', 'e3');
    put('s2', 'e4');
    const r = run('s1');
    expect(SceneEditsResultSchema.parse(r)).toEqual(r);
    expect(r.edits).toEqual([
      { editId: 'e1', request: 'req e1', reply: 'rep e1', changed: ['summary'], undone: false },
      { editId: 'e2', request: 'req e2', reply: 'rep e2', changed: ['slugline', 'location'], undone: true },
    ]);
  });
  it('is empty for a scene with no exchange', () => {
    expect(run('s1').edits).toEqual([]);
  });
});
