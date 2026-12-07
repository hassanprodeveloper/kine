import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createProjectFolders } from '../../project/folders';
import { openProjectDb } from '../../project/db';
import { REAL_PROJECT_MIGRATIONS } from '../../project/__fixtures__/v2-db';
import { appendTurn, turnCost } from './journal';

let root: string;
beforeEach(() => void (root = join(mkdtempSync(join(tmpdir(), 'kine-journal-')), 'p')));
afterEach(() => rmSync(join(root, '..'), { recursive: true, force: true }));

it('two appends get ordered paths and rows', () => {
  createProjectFolders(root);
  const p = openProjectDb(root, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    const tx = { sqlite: p.sqlite };
    appendTurn(tx, { root }, { sessionId: null, runId: null, step: 's', role: 'user', content: { a: 1 }, now: 1 });
    appendTurn(tx, { root }, { sessionId: null, runId: null, step: 's', role: 'assistant', content: { b: 2 }, tokens: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }, now: 2 });
    const rows = p.sqlite.prepare('SELECT role, content_rel_path AS rel, session_id AS sid, input_tokens AS i FROM brain_turn ORDER BY created_at').all();
    expect(rows).toEqual([
      { role: 'user', rel: 'context/brain/replay/000000.json', sid: null, i: null },
      { role: 'assistant', rel: 'context/brain/replay/000001.json', sid: null, i: 1 },
    ]);
    expect(JSON.parse(readFileSync(join(root, 'context/brain/replay/000001.json'), 'utf8'))).toEqual({ b: 2 });
  } finally {
    p.close();
  }
});

it('turnCost is the difference of cumulative totals', () => {
  expect(turnCost(0.1, 0.25)).toBeCloseTo(0.15);
  expect(turnCost(null, 0.2)).toBeNull();
  expect(turnCost(0.3, 0.2)).toBeNull();
});

it('the journal never updates or deletes a turn (FB-R2)', () => {
  const src = readFileSync(join(__dirname, 'journal.ts'), 'utf8');
  expect(src).not.toMatch(/UPDATE brain_turn|DELETE FROM brain_turn/);
});
