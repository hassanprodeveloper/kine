// editor.save and editor.get (E0-T04).
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { emptyEditorProject } from '@kine/schema';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { query as editorGet } from '../../queries/editor-get';
import { command as save, meta } from './save';

const DIR = resolve(__dirname, '../../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
let emitted: unknown[][];
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  emitted = [];
});
afterEach(() => db.close());

const ctx = (): HandlerCtx => {
  const open = {
    root: '/x', readOnly: false, db: { sqlite: db },
    tx: <T>(fn: (t: { sqlite: unknown }) => T) => fn({ sqlite: db }),
    events: { emit: (e: unknown[]) => void emitted.push(e) },
  };
  const engine = { get: () => ({ current: () => open }) };
  return { client: { id: 'c', permissions: [] }, now: 10, projectId: 'p', engine } as unknown as HandlerCtx;
};

it('is discovered with metadata', () => {
  expect(discoverCommands().get('editor.save')).toBeDefined();
  expect(meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
});

it('editor.save emits one editor.updated {rev:1, origin:user}; editor.get returns it', async () => {
  const project = emptyEditorProject();
  project.markers.push({ id: 'm', time: 1, label: 'x', sceneId: null });
  expect(await save.handle(ctx(), { project, baseRev: 0, origin: 'user' })).toEqual({ rev: 1 });
  expect(emitted).toHaveLength(1);
  expect(emitted[0]).toEqual([{ type: 'editor.updated', entityId: 'p', data: { rev: 1, origin: 'user' } }]);
  expect(await editorGet.handle(ctx(), {})).toEqual({ project, rev: 1, fps: 24 });
});
