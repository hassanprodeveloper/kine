import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { projects as projectsTable } from '../app/schema';
import { openSqlite } from '../db/sqlite';
import { StreamHub } from '../events/stream-hub';
import type { Paths, Timers } from '../host/ports';
import { query as projectsList } from '../queries/projects-list';
import { createProjectService, type ProjectService } from '../project/service';
import { ensureStudioLibrary, STUDIO_DIR, type StudioLibraryDeps } from './library';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let appDb: AppDb;
let svc: ProjectService;
let deps: StudioLibraryDeps;
let root: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-studio-'));
  root = join(dir, 'p');
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => {} } as unknown as Timers;
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: root, resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  const clock = { now: () => 5_000_000 };
  svc = createProjectService({
    appDb,
    clock,
    timers,
    hub: new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 100, appVersion: 't', isPidAlive: () => true },
    hooks: [],
  });
  deps = { appDb, projects: svc, clock, migrationsFolder: join(migrations, 'project') };
});
afterEach(() => {
  svc.closeAll();
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const studioNodes = (abs: string) => {
  const db = openSqlite(join(abs, 'project.db'));
  const rows = db.prepare("SELECT type, canvas, idem_key FROM node WHERE type = 'studio'").all();
  db.close();
  return rows;
};

describe('ensureStudioLibrary', () => {
  it('creates _studio with a studio registry row and one studio node, and opens it', () => {
    const id = ensureStudioLibrary(deps, root);
    const abs = join(root, STUDIO_DIR);
    expect(existsSync(join(abs, 'project.db'))).toBe(true);
    const rows = appDb.orm.select().from(projectsTable).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id, kind: 'studio', absPath: abs });
    expect(svc.current(id)).toBeDefined();
    expect(studioNodes(abs)).toEqual([{ type: 'studio', canvas: 'studio', idem_key: 'studio' }]);
  });

  it('is idempotent across restarts: one row, one node, same id', () => {
    const a = ensureStudioLibrary(deps, root);
    svc.closeAll();
    const b = ensureStudioLibrary(deps, root);
    expect(b).toBe(a);
    expect(appDb.orm.select().from(projectsTable).all()).toHaveLength(1);
    expect(studioNodes(join(root, STUDIO_DIR))).toHaveLength(1);
  });

  it('adopts an existing _studio folder when the registry row is lost', () => {
    const a = ensureStudioLibrary(deps, root);
    svc.closeAll();
    appDb.orm.delete(projectsTable).run();
    const b = ensureStudioLibrary(deps, root);
    expect(b).toBe(a);
    expect(appDb.orm.select().from(projectsTable).all()).toHaveLength(1);
  });

  it('projects.list excludes the library', () => {
    ensureStudioLibrary(deps, root);
    const made = svc.create({ name: 'Film', root });
    const ctx = { engine: { get: () => appDb, paths: { userData: join(dir, 'ud') } } } as unknown as Parameters<typeof projectsList.handle>[0];
    const out = projectsList.handle(ctx, {}) as { projects: { id: string }[] };
    expect(out.projects.map((p) => p.id)).toEqual([made.id]);
  });
});
