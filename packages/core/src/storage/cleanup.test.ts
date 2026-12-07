import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyDeleteUnselected, applyPurgeProxies, planDeleteUnselected, planPurgeProxies } from './cleanup';

let root: string;
let db: InstanceType<typeof Database>;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kine-clean-')));
  db = new Database(':memory:');
  db.exec(`
    CREATE TABLE asset (id TEXT PRIMARY KEY, role TEXT, rel_path TEXT, state TEXT, size_bytes INTEGER);
    CREATE TABLE card (id TEXT PRIMARY KEY, shot_id TEXT, selected_take_id TEXT, current_take_id TEXT, deleted_at INTEGER);
    CREATE TABLE take (id TEXT PRIMARY KEY, card_id TEXT, parent_take_id TEXT, request_json TEXT, status TEXT, output_asset_id TEXT, approved_at INTEGER, created_at INTEGER, deleted_at INTEGER);
    CREATE TABLE shot (id TEXT PRIMARY KEY, scene_id TEXT, order_key TEXT, chain_prev INTEGER);
    CREATE TABLE look (id TEXT PRIMARY KEY, locked_sheet_asset_id TEXT);`);
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});

let n = 0;
function take(id: string, card: string, bytes: number, o: { approved?: boolean; parent?: string; req?: string } = {}): void {
  const rel = `takes/${id}.mp4`;
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), Buffer.alloc(bytes));
  db.prepare("INSERT INTO asset VALUES (?, 'take', ?, 'ready', ?)").run(`a-${id}`, rel, bytes);
  db.prepare("INSERT INTO take VALUES (?, ?, ?, ?, 'ready', ?, ?, ?, NULL)").run(id, card, o.parent ?? null, o.req ?? '{}', `a-${id}`, o.approved ? 1 : null, ++n);
}
function fixture(): void {
  db.exec("INSERT INTO shot VALUES ('sh1','sc1','a',0),('sh2','sc1','b',1),('sh3','sc2','a',0)");
  db.exec("INSERT INTO card VALUES ('c1','sh1','t1b','t1b',NULL),('c2','sh2','t2b','t2b',NULL),('c3','sh3','t3b','t3b',NULL)");
  // c1 is the chain source of sh2: none of its takes are listed.
  take('t1a', 'c1', 10);
  take('t1b', 'c1', 10);
  take('t2a', 'c2', 100); // listed
  take('t2b', 'c2', 100); // selected
  take('t2c', 'c2', 100, { approved: true }); // approved
  take('t2d', 'c2', 100, { req: '{"ref":"a-t2e"}' }); // listed, but t2e is referenced by it? no: t2d names t2e
  take('t2e', 'c2', 100); // referenced by t2d
  take('t2f', 'c2', 100); // parent of t2g
  take('t2g', 'c2', 100, { parent: 't2f' });
  take('t3a', 'c3', 1000); // listed (other scene)
  take('t3b', 'c3', 1000);
}

describe('delete unselected takes', () => {
  it('dry run lists exactly the unselected, unapproved, unreferenced, non-chain takes and moves nothing', () => {
    fixture();
    const plan = planDeleteUnselected(db, root, 'project', 'p');
    expect(plan.items.map((i) => i.takeId).sort()).toEqual(['t2a', 't2d', 't2g', 't3a']);
    expect(plan.bytes).toBe(100 + 100 + 100 + 1000);
    expect(existsSync(join(root, 'takes/t2a.mp4'))).toBe(true);
    expect(db.prepare('SELECT COUNT(*) AS n FROM take WHERE deleted_at IS NOT NULL').get()).toEqual({ n: 0 });
  });
  it('scene scope only lists that scene', () => {
    fixture();
    expect(planDeleteUnselected(db, root, 'scene', 'sc2').items.map((i) => i.takeId)).toEqual(['t3a']);
  });
  it('a locked look sheet is a reference', () => {
    fixture();
    db.exec("INSERT INTO look VALUES ('l1','a-t3a')");
    expect(planDeleteUnselected(db, root, 'scene', 'sc2').items).toEqual([]);
  });
  it('the real run trashes only the planned files and marks rows deleted', async () => {
    fixture();
    const trashed: string[] = [];
    await applyDeleteUnselected(db, root, planDeleteUnselected(db, root, 'scene', 'sc2'), (p) => (trashed.push(p), Promise.resolve()), 77);
    expect(trashed).toEqual([join(root, 'takes/t3a.mp4')]);
    expect(db.prepare('SELECT deleted_at FROM take WHERE id = ?').get('t3a')).toEqual({ deleted_at: 77 });
    expect(db.prepare("SELECT state FROM asset WHERE id = 'a-t3a'").get()).toEqual({ state: 'deleted' });
    expect(db.prepare('SELECT deleted_at FROM take WHERE id = ?').get('t3b')).toEqual({ deleted_at: null });
  });
});

describe('purge proxies', () => {
  it('lists proxy bytes, then deletes the files and marks rows deleted', () => {
    mkdirSync(join(root, 'proxies'));
    writeFileSync(join(root, 'proxies/p1.mp4'), Buffer.alloc(30));
    writeFileSync(join(root, 'proxies/p2.jpg'), Buffer.alloc(5));
    db.exec("INSERT INTO asset VALUES ('p1','proxy','proxies/p1.mp4','ready',30),('p2','proxy','proxies/p2.jpg','ready',5),('o','take','takes/o.mp4','ready',1)");
    const plan = planPurgeProxies(db, root);
    expect(plan).toEqual({ items: [{ assetId: 'p1', relPath: 'proxies/p1.mp4', bytes: 30 }, { assetId: 'p2', relPath: 'proxies/p2.jpg', bytes: 5 }], bytes: 35 });
    expect(existsSync(join(root, 'proxies/p1.mp4'))).toBe(true);
    applyPurgeProxies(db, root, plan);
    expect(existsSync(join(root, 'proxies/p1.mp4'))).toBe(false);
    expect(db.prepare("SELECT COUNT(*) AS n FROM asset WHERE state = 'deleted'").get()).toEqual({ n: 2 });
  });
});
