import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command as del } from './delete-unselected-takes';
import { command as purge } from './purge-proxies';

let root: string;
let db: InstanceType<typeof Database>;
const calls: unknown[] = [];
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'kine-stc-')));
  calls.length = 0;
  db = new Database(':memory:');
  db.exec(`
    CREATE TABLE asset (id TEXT PRIMARY KEY, role TEXT, rel_path TEXT, state TEXT, size_bytes INTEGER);
    CREATE TABLE card (id TEXT PRIMARY KEY, shot_id TEXT, selected_take_id TEXT, current_take_id TEXT, deleted_at INTEGER);
    CREATE TABLE take (id TEXT PRIMARY KEY, card_id TEXT, parent_take_id TEXT, request_json TEXT, status TEXT, output_asset_id TEXT, approved_at INTEGER, created_at INTEGER, deleted_at INTEGER);
    CREATE TABLE shot (id TEXT PRIMARY KEY, scene_id TEXT, order_key TEXT, chain_prev INTEGER);
    CREATE TABLE look (id TEXT PRIMARY KEY, locked_sheet_asset_id TEXT);`);
  mkdirSync(join(root, 'takes'));
  writeFileSync(join(root, 'takes/a.mp4'), Buffer.alloc(40));
  writeFileSync(join(root, 'takes/b.mp4'), Buffer.alloc(9));
  db.exec(`INSERT INTO shot VALUES ('sh','sc','a',0); INSERT INTO card VALUES ('c','sh','tb','tb',NULL);
    INSERT INTO asset VALUES ('aa','take','takes/a.mp4','ready',40),('ab','take','takes/b.mp4','ready',9);
    INSERT INTO take VALUES ('ta','c',NULL,'{}','ready','aa',NULL,1,NULL),('tb','c',NULL,'{}','ready','ab',NULL,2,NULL);`);
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});
const ctx = (readOnly = false) => {
  const open = { id: 'p', root, readOnly, db: { sqlite: db } };
  const engine = {
    get: (k: string) => (k === 'projects' ? { current: () => open } : { call: (m: string, p: unknown) => (calls.push([m, p]), Promise.resolve(null)) }),
  } as unknown as EngineContext;
  return { client: { id: 'c', permissions: [] }, now: 9, engine, projectId: 'p' } as HandlerCtx;
};

describe('storage commands', () => {
  it('are discovered and destructive', () => {
    for (const t of ['storage.deleteUnselectedTakes', 'storage.purgeProxies']) expect(discoverCommands().get(t)?.stream).toBe('project');
  });
  it('dryRun lists the bytes and calls nothing', async () => {
    const r = await del.handle(ctx(), { scope: 'project', id: 'p', dryRun: true });
    expect(r).toEqual({ items: [{ takeId: 'ta', relPath: 'takes/a.mp4', bytes: 40 }], bytes: 40 });
    expect(calls).toEqual([]);
    expect(existsSync(join(root, 'takes/a.mp4'))).toBe(true);
  });
  it('the real run trashes through host RPC for the listed file only', async () => {
    await del.handle(ctx(), { scope: 'project', id: 'p', dryRun: false });
    expect(calls).toEqual([['shell.trashItem', { absPath: join(root, 'takes/a.mp4') }]]);
    expect(db.prepare("SELECT state FROM asset WHERE id = 'aa'").get()).toEqual({ state: 'deleted' });
  });
  it('purgeProxies dry run then real run', () => {
    mkdirSync(join(root, 'proxies'));
    writeFileSync(join(root, 'proxies/p.mp4'), Buffer.alloc(3));
    db.exec("INSERT INTO asset VALUES ('px','proxy','proxies/p.mp4','ready',3)");
    expect(purge.handle(ctx(), { projectId: 'p', dryRun: true })).toMatchObject({ bytes: 3 });
    expect(existsSync(join(root, 'proxies/p.mp4'))).toBe(true);
    purge.handle(ctx(), { projectId: 'p', dryRun: false });
    expect(existsSync(join(root, 'proxies/p.mp4'))).toBe(false);
  });
  it('a read-only film refuses', async () => {
    await expect(del.handle(ctx(true), { scope: 'project', id: 'p', dryRun: false })).rejects.toBeDefined();
  });
});
