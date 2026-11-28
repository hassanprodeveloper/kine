// media.reveal (03 §3): resolves the asset's original inside the project root, then asks main to show it (host RPC shell.showItemInFolder).
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineContext } from '../../modules';
import { createMediaResolver } from '../../media/resolve';
import type { HandlerCtx } from '../define';
import { discoverCommands } from '../registry';
import { command } from './reveal';

let dir: string;
let db: InstanceType<typeof Database>;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'kine-reveal-')));
  db = new Database(':memory:');
  db.exec('CREATE TABLE asset (id TEXT PRIMARY KEY, kind TEXT, role TEXT, rel_path TEXT, state TEXT, mime TEXT, parent_asset_id TEXT, created_at INTEGER)');
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function rig() {
  const calls: Array<{ method: string; params: unknown }> = [];
  const open = { id: 'p', root: join(dir, 'proj'), db: { sqlite: db }, events: { on: () => () => undefined } };
  const projects = { current: (id: string) => (id === 'p' ? open : undefined), onClosed: () => () => undefined };
  const mediaResolver = createMediaResolver({ projects: projects as never });
  const hostRpc = { call: (method: string, params: unknown) => (calls.push({ method, params }), Promise.resolve(null)) };
  const engine = { get: (k: string) => ({ projects, mediaResolver, hostRpc })[k as 'hostRpc'] } as unknown as EngineContext;
  const ctx = (projectId: string | undefined = 'p') => ({ client: { id: 'c', permissions: [] }, now: 1, engine, ...(projectId === undefined ? {} : { projectId }) }) as HandlerCtx;
  return { calls, ctx, resolver: mediaResolver };
}
const add = (id: string, rel: string, state = 'ready'): void =>
  void db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,mime,created_at) VALUES (?, 'video','take',?,?,'video/mp4',1)").run(id, rel, state);

describe('media.reveal', () => {
  it('is discovered by convention, on the project stream', () => {
    expect(discoverCommands().get('media.reveal')?.stream).toBe('project');
  });

  it('asks main to show the original inside the project root', async () => {
    const { calls, ctx } = rig();
    mkdirSync(join(dir, 'proj', 'takes'), { recursive: true });
    writeFileSync(join(dir, 'proj', 'takes', 'T01.mp4'), 'x');
    add('a1', 'takes/T01.mp4');
    expect(await command.handle(ctx(), { assetId: 'a1' })).toEqual({});
    expect(calls).toEqual([{ method: 'shell.showItemInFolder', params: { absPath: join(dir, 'proj', 'takes', 'T01.mp4') } }]);
  });

  it('refuses a file that resolves outside the project root (symlink escape) with permission_denied, and never calls main', async () => {
    const { calls, ctx } = rig();
    mkdirSync(join(dir, 'proj'), { recursive: true });
    writeFileSync(join(dir, 'secret.mp4'), 'x');
    symlinkSync(join(dir, 'secret.mp4'), join(dir, 'proj', 'link.mp4'));
    add('a1', 'link.mp4');
    await expect(command.handle(ctx(), { assetId: 'a1' })).rejects.toMatchObject({ kine: { code: 'permission_denied' } });
    expect(calls).toEqual([]);
  });

  it('an unknown or not-ready asset, or no open project, is invalid_request (Q-1-90)', async () => {
    const { calls, ctx } = rig();
    add('a2', 'takes/x.mp4', 'pending');
    await expect(command.handle(ctx(), { assetId: 'nope' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(command.handle(ctx(), { assetId: 'a2' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    await expect(command.handle(ctx(undefined), { assetId: 'a2' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(calls).toEqual([]);
  });

  it('rejects an empty asset id at the schema', () => {
    expect(command.payload.safeParse({ assetId: '' }).success).toBe(false);
  });
});
