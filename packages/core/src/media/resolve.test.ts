import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { createProjectService, type OpenProject, type ProjectService } from '../project/service';
import { hook as interruptStale } from '../project/hooks/interrupt-stale-nodes';
import { createMediaResolver, type MediaResolver } from './resolve';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let open: OpenProject;
let r: MediaResolver;

const timers: Timers = { setTimeout: () => 0, clearTimeout: () => undefined };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-media-resolve-'));
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  svc = createProjectService({
    appDb,
    clock: { now: () => 1 },
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: process.pid, appVersion: 't' },
    hooks: [interruptStale],
  });
  const p = svc.create({ name: 'Film', root: join(dir, 'projects') });
  open = svc.open(p.id);
  r = createMediaResolver({ projects: svc, lruSize: 3 });
});
afterEach(() => {
  r.dispose();
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

function addAsset(a: { id: string; kind?: string; role?: string; rel: string; state?: string; parent?: string; mime?: string | null; write?: boolean }): void {
  if (a.write !== false) {
    mkdirSync(join(open.root, 'assets'), { recursive: true });
    writeFileSync(join(open.root, a.rel), 'x');
  }
  open.tx((tx) =>
    tx.sqlite
      .prepare('INSERT INTO asset (id,kind,role,rel_path,state,origin,parent_asset_id,mime,created_at) VALUES (?,?,?,?,?,?,?,?,1)')
      .run(a.id, a.kind ?? 'video', a.role ?? 'take', a.rel, a.state ?? 'ready', 'generated', a.parent ?? null, a.mime === undefined ? 'video/mp4' : a.mime),
  );
}
const expectCode = (fn: () => unknown, code: string): void => {
  try {
    fn();
  } catch (e) {
    expect((e as { kine?: { code: string } }).kine?.code).toBe(code);
    return;
  }
  throw new Error('did not throw');
};

describe('media resolver', () => {
  it('resolves a ready asset to its real absolute path and mime', () => {
    addAsset({ id: 'a1', rel: 'assets/a1.mp4' });
    expect(r.resolve(open.id, 'a1', 'original')).toEqual({ absPath: realpathSync(join(open.root, 'assets/a1.mp4')), mime: 'video/mp4' });
  });

  it('is null for unknown project/asset, not-ready states and prototype keys', () => {
    addAsset({ id: 'p1', rel: 'assets/p1.mp4', state: 'pending' });
    for (const st of ['downloading', 'failed', 'lost', 'deleted']) addAsset({ id: `s-${st}`, rel: `assets/${st}.mp4`, state: st });
    expect(r.resolve(open.id, 'nope', 'original')).toBeNull();
    expect(r.resolve('other', 'p1', 'original')).toBeNull();
    for (const id of ['p1', 's-downloading', 's-failed', 's-lost', 's-deleted']) expect(r.resolve(open.id, id, 'original'), id).toBeNull();
    for (const id of ['constructor', '__proto__', 'toString']) {
      expect(r.resolve(open.id, id, 'original')).toBeNull();
      expect(r.resolve(id, 'p1', 'original')).toBeNull();
    }
    expect(r.resolve(open.id, 'p1', 'bogus')).toBeNull();
  });

  it('variants: proxy child, original fallback (DL-31), poster, default by kind', () => {
    addAsset({ id: 'v', rel: 'assets/v.mp4' });
    expect(r.resolve(open.id, 'v', 'default')?.absPath).toMatch(/v\.mp4$/);
    expect(r.resolve(open.id, 'v', 'proxy')?.absPath).toMatch(/v\.mp4$/);
    expect(r.resolve(open.id, 'v', 'poster')).toBeNull();
    addAsset({ id: 'vp', role: 'proxy', rel: 'proxies/vp.mp4', parent: 'v' });
    addAsset({ id: 'vq', kind: 'image', role: 'poster', rel: 'proxies/vq.jpg', parent: 'v', mime: 'image/jpeg' });
    mkdirSync(join(open.root, 'proxies'), { recursive: true });
    r.dispose();
    r = createMediaResolver({ projects: svc, lruSize: 3 });
    expect(r.resolve(open.id, 'v', 'default')?.absPath).toMatch(/vp\.mp4$/);
    expect(r.resolve(open.id, 'v', 'proxy')?.absPath).toMatch(/vp\.mp4$/);
    expect(r.resolve(open.id, 'v', 'original')?.absPath).toMatch(/v\.mp4$/);
    expect(r.resolve(open.id, 'v', 'poster')).toMatchObject({ mime: 'image/jpeg' });
    addAsset({ id: 'img', kind: 'image', rel: 'assets/i.png', mime: null });
    addAsset({ id: 'imgp', kind: 'image', role: 'proxy', rel: 'assets/ip.png', parent: 'img', state: 'pending' });
    expect(r.resolve(open.id, 'img', 'default')).toMatchObject({ mime: 'image/png' }); // extension fallback, original for images
  });

  it('a failed or pending proxy falls back to the original (DL-31); a ready .webm proxy resolves as video/webm', () => {
    addAsset({ id: 'w', rel: 'assets/w.mp4' });
    addAsset({ id: 'wp', role: 'proxy', rel: 'proxies/w.mp4', parent: 'w', state: 'failed' });
    for (const v of ['proxy', 'default']) expect(r.resolve(open.id, 'w', v)?.absPath, v).toMatch(/w\.mp4$/);
    expect(r.resolve(open.id, 'w', 'proxy')?.absPath).not.toMatch(/proxies/);
    open.tx((tx) => tx.sqlite.prepare("DELETE FROM asset WHERE id = 'wp'").run());
    addAsset({ id: 'ww', role: 'proxy', rel: 'proxies/w.webm', parent: 'w', mime: null });
    open.tx(() => open.events.emit([{ type: 'asset.updated', entityId: 'ww', data: { state: 'ready' } }]));
    expect(r.resolve(open.id, 'w', 'proxy')).toMatchObject({ mime: 'video/webm' });
    expect(r.resolve(open.id, 'w', 'default')?.absPath).toMatch(/w\.webm$/);
  });

  it('403-class: traversal and symlink escape throw permission_denied', () => {
    addAsset({ id: 'tr', rel: '../outside.txt', write: false });
    writeFileSync(join(dir, 'outside.txt'), 'secret');
    expectCode(() => r.resolve(open.id, 'tr', 'original'), 'permission_denied');
    mkdirSync(join(open.root, 'assets'), { recursive: true });
    symlinkSync(join(dir, 'outside.txt'), join(open.root, 'assets/link.mp4'));
    addAsset({ id: 'ln', rel: 'assets/link.mp4', write: false });
    expectCode(() => r.resolve(open.id, 'ln', 'original'), 'permission_denied');
    addAsset({ id: 'abs', rel: join(dir, 'outside.txt'), write: false });
    expectCode(() => r.resolve(open.id, 'abs', 'original'), 'permission_denied');
  });

  it('a base that is not ready serves no variant even when its proxy and poster are ready', () => {
    addAsset({ id: 'bd', rel: 'assets/bd.mp4', state: 'deleted' });
    addAsset({ id: 'bdp', role: 'proxy', rel: 'proxies/bdp.mp4', parent: 'bd' });
    addAsset({ id: 'bdq', kind: 'image', role: 'poster', rel: 'proxies/bdq.jpg', parent: 'bd', mime: 'image/jpeg' });
    for (const v of ['default', 'proxy', 'poster', 'original']) expect(r.resolve(open.id, 'bd', v), v).toBeNull();
  });

  it('empty or NUL rel_path is unavailable (null), not forbidden', () => {
    addAsset({ id: 'em', rel: '', write: false });
    addAsset({ id: 'nu', rel: 'assets/a\u0000b.mp4', write: false });
    expect(r.resolve(open.id, 'em', 'original')).toBeNull();
    expect(r.resolve(open.id, 'nu', 'original')).toBeNull();
  });

  it('a missing file inside the root still resolves (main answers 404 on open)', () => {
    addAsset({ id: 'gh', rel: 'assets/ghost.mp4', write: false });
    expect(r.resolve(open.id, 'gh', 'original')?.absPath).toBe(join(realpathSync(open.root), 'assets/ghost.mp4'));
  });

  it('caches, and asset.updated invalidates the project entries', () => {
    addAsset({ id: 'c', rel: 'assets/c.mp4' });
    expect(r.resolve(open.id, 'c', 'original')).not.toBeNull();
    // change the row behind the cache's back: the cached answer stays
    open.tx((tx) => tx.sqlite.prepare("UPDATE asset SET state='deleted' WHERE id='c'").run());
    expect(r.resolve(open.id, 'c', 'original')).not.toBeNull();
    open.tx(() => open.events.emit([{ type: 'asset.updated', entityId: 'c', data: { state: 'deleted' } }]));
    expect(r.resolve(open.id, 'c', 'original')).toBeNull();
  });

  it('evicts least recently used entries beyond the size', () => {
    for (const id of ['e1', 'e2', 'e3', 'e4']) addAsset({ id, rel: `assets/${id}.mp4` });
    for (const id of ['e1', 'e2', 'e3']) r.resolve(open.id, id, 'original');
    r.resolve(open.id, 'e1', 'original'); // e1 most recent; e2 is the LRU
    r.resolve(open.id, 'e4', 'original'); // evicts e2
    open.tx((tx) => tx.sqlite.prepare("UPDATE asset SET state='deleted'").run());
    expect(r.resolve(open.id, 'e1', 'original')).not.toBeNull();
    expect(r.resolve(open.id, 'e2', 'original')).toBeNull();
  });

  it('closing the project drops its entries and answers null', () => {
    addAsset({ id: 'z', rel: 'assets/z.mp4' });
    expect(r.resolve(open.id, 'z', 'original')).not.toBeNull();
    svc.close(open.id);
    expect(r.resolve(open.id, 'z', 'original')).toBeNull();
  });
});
