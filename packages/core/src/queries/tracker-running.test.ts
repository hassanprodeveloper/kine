import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { openProjectDb } from '../project/db';
import { countRunningAcross } from './tracker-activity';
import { query, runningItems } from './tracker-running';

const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

function open() {
  const dir = mkdtempSync(join(tmpdir(), 'kine-running-'));
  dirs.push(dir);
  const db = openProjectDb(dir, { migrationsFolder: resolve(__dirname, '../../../../migrations/project') });
  db.sqlite.pragma('foreign_keys = OFF');
  return db;
}
type Db = ReturnType<typeof open>;
const run = (db: Db, sql: string, ...a: unknown[]) => db.sqlite.prepare(sql).run(...a);

function card(db: Db, id: string, kind: string, extra: { look?: string; shot?: string } = {}) {
  run(db, 'INSERT INTO card (id, node_id, kind, look_id, shot_id) VALUES (?, ?, ?, ?, ?)', id, `n-${id}`, kind, extra.look ?? null, extra.shot ?? null);
}
function attempt(db: Db, cardId: string, state: string, at: number, model: string | null, prompt = '') {
  const t = `t-${cardId}-${at}`;
  run(db, "INSERT INTO take (id, card_id, number, kind, provider, request_json, status, created_at) VALUES (?, ?, ?, 'draft', 'p', ?, 'generating', 1)", t, cardId, at, JSON.stringify({ prompt }));
  run(db, "INSERT INTO attempt (id, take_id, number, trigger, state, created_at) VALUES (?, ?, 1, 'user', ?, ?)", `a-${cardId}-${at}`, t, state, at);
  if (model !== null) {
    run(db, "INSERT INTO job (id, attempt_id, provider, model_id, idem_key, mode, submit_started_at) VALUES (?, ?, 'p', ?, ?, 'async', 1)", `j-${t}`, `a-${cardId}-${at}`, model, `k-${t}`);
  }
}

function seedProject() {
  const db = open();
  run(db, "INSERT INTO subject (id, kind, name, slug, node_id) VALUES ('su', 'character', 'Mara', 'mara', 'n')");
  run(db, "INSERT INTO look (id, subject_id, name, slug) VALUES ('lk', 'su', 'Rain coat', 'rain')");
  run(db, "INSERT INTO scene (id, order_key, folder_name, shots_node_id) VALUES ('sc', 'a', 'S005_night', 'shots-node')");
  run(db, "INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, spec_json) VALUES ('sh', 'sc', 'a', 'SH02', 4, '{}')");
  card(db, 'c-sheet', 'sheet', { look: 'lk' });
  card(db, 'c-shot', 'shot_video', { shot: 'sh' });
  attempt(db, 'c-shot', 'downloading', 20, 'known');
  attempt(db, 'c-sheet', 'generating', 10, 'unknown-model');
  attempt(db, 'c-sheet', 'ready', 5, 'known');
  attempt(db, 'c-sheet', 'failed', 6, 'known');
  attempt(db, 'c-sheet', 'paused', 7, 'known');
  return db;
}
function seedStudio() {
  const db = open();
  card(db, 'c-st', 'studio');
  attempt(db, 'c-st', 'submitting', 3, 'known', 'x'.repeat(60));
  attempt(db, 'c-st', 'waiting', 4, 'known');
  return db;
}
const names = (id: string) => (id === 'known' ? 'Known Model' : undefined);

describe('tracker.running (DL-83)', () => {
  it('lists only running attempts, by startedAt, with labels, targets and model names', () => {
    expect(runningItems(seedProject().sqlite, names)).toEqual([
      { attemptId: 'a-c-sheet-10', kind: 'sheet', label: 'Mara · Rain coat', modelName: 'unknown-model', state: 'generating', startedAt: 10, target: { subjectId: 'su', lookId: 'lk', cardId: 'c-sheet' } },
      { attemptId: 'a-c-shot-20', kind: 'shot_video', label: 'S5 · Shot 2', modelName: 'Known Model', state: 'downloading', startedAt: 20, target: { cardId: 'c-shot', nodeId: 'shots-node' } },
    ]);
  });

  it('lists a running start or end frame under its shot, so the list matches the count', () => {
    const db = seedProject();
    card(db, 'c-end', 'keyframe_end', { shot: 'sh' });
    card(db, 'c-start', 'keyframe_start', { shot: 'sh' });
    attempt(db, 'c-end', 'generating', 30, 'known');
    attempt(db, 'c-start', 'submitting', 40, 'known');
    expect(runningItems(db.sqlite, names).slice(2)).toEqual([
      { attemptId: 'a-c-end-30', kind: 'shot_video', label: 'S5 · Shot 2 · End frame', modelName: 'Known Model', state: 'generating', startedAt: 30, target: { cardId: 'c-end', nodeId: 'shots-node' } },
      { attemptId: 'a-c-start-40', kind: 'shot_video', label: 'S5 · Shot 2 · Start frame', modelName: 'Known Model', state: 'submitting', startedAt: 40, target: { cardId: 'c-start', nodeId: 'shots-node' } },
    ]);
  });

  it('studio label is the first 48 characters of the prompt', () => {
    const [item] = runningItems(seedStudio().sqlite, names);
    expect(item).toMatchObject({ kind: 'studio', label: 'x'.repeat(48), modelName: 'Known Model', state: 'submitting', target: { cardId: 'c-st' } });
  });

  it('handler groups per project in app-db order, "Studio" for the library, count equals tracker.activity', () => {
    const p = seedProject();
    const s = seedStudio();
    const rows = [
      { id: 'p1', name: 'Film', kind: 'project' },
      { id: 'p2', name: 'Library', kind: 'studio' },
      { id: 'p3', name: 'Closed', kind: 'project' },
    ];
    const dbs: Record<string, Db> = { p1: p, p2: s };
    const engine = {
      get: (k: string) =>
        k === 'catalog'
          ? { get: (id: string) => (id === 'known' ? { displayName: 'Known Model' } : undefined) }
          : k === 'appDb'
            ? { orm: { select: () => ({ from: () => ({ all: () => rows }) }) } }
            : { current: (id: string) => (dbs[id] === undefined ? undefined : { db: dbs[id] }) },
    };
    const out = query.handle({ engine } as never, {} as never) as { groups: { projectId: string; projectName: string; items: unknown[] }[] };
    expect(out.groups.map((g) => [g.projectId, g.projectName, g.items.length])).toEqual([['p1', 'Film', 2], ['p2', 'Studio', 1]]);
    expect(out.groups.reduce((n, g) => n + g.items.length, 0)).toBe(countRunningAcross([p.sqlite, s.sqlite]));
  });
});
