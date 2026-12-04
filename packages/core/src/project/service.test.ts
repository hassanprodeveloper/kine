import { makeRegistryPathResolver } from './registry-path';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Event } from '@kine/schema';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../app/db';
import { openSqlite } from '../db/sqlite';
import { StreamHub, type HubSink } from '../events/stream-hub';
import { KineErrorException } from '../errors';
import type { Paths, Timers } from '../host/ports';
import { PROJECT_FOLDERS } from './folders';
import { buildHooks, defineProjectHook, type ProjectHook } from './hooks';
import { hook as interruptStale } from './hooks/interrupt-stale-nodes';
import { hook as elementsNode } from './hooks/elements-node';
import { hook as pipelineEnd } from './hooks/pipeline-end-nodes';
import { LOCK_REL } from './lock';
import { createProjectService, type ProjectService } from './service';

const migrations = resolve(__dirname, '../../../../migrations');
/** `schema_version` mirrors the migration count (02 §3, Q-2-43): read from the journal, never a literal. */
const migrationCount = (JSON.parse(readFileSync(join(migrations, 'project', 'meta', '_journal.json'), 'utf8')) as { entries: unknown[] }).entries.length;
let dir: string;
let appDb: AppDb;
let clock: number;
let alive: Set<number>;
let timers: { pending: { cb: () => void; ms: number }[] } & Timers;
let hub: StreamHub;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-svc-'));
  clock = 5_000_000;
  alive = new Set([100]);
  const pending: { cb: () => void; ms: number }[] = [];
  timers = {
    pending,
    setTimeout: (cb, ms) => {
      const t = { cb, ms };
      pending.push(t);
      return t;
    },
    clearTimeout: (h) => {
      const i = pending.indexOf(h as (typeof pending)[number]);
      if (i >= 0) pending.splice(i, 1);
    },
  };
  const paths: Paths = { userData: join(dir, 'ud'), projectsRoot: join(dir, 'p'), resources: dir, temp: dir, migrations };
  appDb = openAppDb(paths);
  hub = new StreamHub({ timers });
});
afterEach(() => {
  appDb.close();
  rmSync(dir, { recursive: true, force: true });
});

const make = (over: { instance?: string; pid?: number; hostname?: string; hooks?: ProjectHook[]; hub?: StreamHub } = {}): ProjectService =>
  createProjectService({
    appDb,
    clock: { now: () => clock },
    timers,
    hub: over.hub ?? new StreamHub({ timers }),
    migrationsFolder: join(migrations, 'project'),
    lockEnv: {
      appInstanceId: over.instance ?? 'inst-1',
      hostname: over.hostname ?? 'host-a',
      pid: over.pid ?? 100,
      appVersion: '0.0.0-test',
      isPidAlive: (p) => alive.has(p),
    },
    hooks: over.hooks ?? [interruptStale],
  });
const root = (): string => join(dir, 'projects');
const appDbCount = (abs: string): number => {
  const db = openSqlite(join(abs, 'project.db'));
  const n = (db.prepare("SELECT COUNT(*) AS n FROM node WHERE type IN ('film','editor')").get() as { n: number }).n;
  db.close();
  return n;
};
const errCode = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    return (e as KineErrorException).kine.code;
  }
  return 'none';
};

describe('create', () => {
  it('creates the folder tree, a migrated project.db, the project row and the registry row', () => {
    const svc = make();
    const p = svc.create({ name: 'My Film', root: root() });
    expect(p.slug).toBe('my-film');
    expect(p.absPath).toBe(join(resolve(root()), 'my-film'));
    for (const f of PROJECT_FOLDERS) expect(existsSync(join(p.absPath, f)), f).toBe(true);
    expect(PROJECT_FOLDERS).toEqual(['.kine', 'context', 'context/history', 'context/runs', 'script', 'scenes', 'proxies', 'imports', 'exports', 'tmp']);
    for (const later of ['sheets', 'skills', 'audio']) expect(existsSync(join(p.absPath, later))).toBe(false);
    expect(existsSync(join(p.absPath, LOCK_REL))).toBe(false);

    const db = openSqlite(join(p.absPath, 'project.db'));
    const row = db.prepare('SELECT * FROM project').get() as Record<string, unknown>;
    db.close();
    expect(row).toMatchObject({ id: p.id, name: 'My Film', slug: 'my-film', schema_version: migrationCount, settings_json: '{}', created_at: clock });

    const reg = appDb.sqlite.prepare('SELECT * FROM projects WHERE id = ?').get(p.id);
    expect(reg).toMatchObject({ id: p.id, name: 'My Film', abs_path: p.absPath, last_opened_at: null, missing: 0 });
  });

  it('gives colliding names -2, -3 (case-insensitive)', () => {
    const svc = make();
    expect(svc.create({ name: 'Film', root: root() }).slug).toBe('film');
    expect(svc.create({ name: 'FILM', root: root() }).slug).toBe('film-2');
    expect(svc.create({ name: 'film!', root: root() }).slug).toBe('film-3');
  });

  it('shortens the slug with a warning when the projects root is deep', () => {
    const base = resolve(root());
    const deep = join(base, 'd'.repeat(170 - base.length - 1));
    const p = make().create({ name: 'a'.repeat(40), root: deep });
    expect(p.warnings).toHaveLength(1);
    expect(p.absPath.length).toBeLessThan(200);
  });

  it('refuses when the root alone is too long', () => {
    expect(errCode(() => make().create({ name: 'x', root: join(root(), 'd'.repeat(220)) }))).toBe('invalid_request');
  });

  it('rolls back the folder and registry row when a create hook throws', () => {
    const bad = defineProjectHook({
      id: 'bad',
      onCreate() {
        throw new Error('boom');
      },
    });
    expect(() => make({ hooks: [bad] }).create({ name: 'Doomed', root: root() })).toThrow('boom');
    expect(readdirSync(root())).toEqual([]);
    expect(appDb.sqlite.prepare('SELECT COUNT(*) AS n FROM projects').get()).toEqual({ n: 0 });
  });

  it('runs onCreate hooks inside the create transaction and persists their events', () => {
    const h = defineProjectHook({
      id: 'seed',
      onCreate(tx, ctx) {
        tx.sqlite
          .prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','script','root','script','ready','none',?,?)")
          .run(ctx.now, ctx.now);
        ctx.emit([{ type: 'node.upserted', entityId: 'n1', data: { type: 'script', state: 'ready' } }]);
      },
    });
    const p = make({ hooks: [h] }).create({ name: 'Hooked', root: root() });
    const db = openSqlite(join(p.absPath, 'project.db'));
    expect(db.prepare('SELECT COUNT(*) AS n FROM node').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT type, entity_id FROM event').all()).toEqual([{ type: 'node.upserted', entity_id: 'n1' }]);
    db.close();
  });
});

describe('legacy userData registry paths (DL-95 2)', () => {
  const legacyUd = (): string => join(dir, 'old');
  const makeWith = (): ProjectService =>
    createProjectService({
      appDb,
      clock: { now: () => clock },
      timers,
      hub: new StreamHub({ timers }),
      migrationsFolder: join(migrations, 'project'),
      lockEnv: { appInstanceId: 'inst-1', hostname: 'host-a', pid: 100, appVersion: '0.0.0-test', isPidAlive: (p) => alive.has(p) },
      hooks: [],
      resolvePath: makeRegistryPathResolver({ userData: join(dir, 'new'), legacyUserData: legacyUd() }),
    });

  it('opens a row under the vanished legacy folder from the new folder, leaving the row untouched', () => {
    const svc = makeWith();
    const p = svc.create({ name: 'Film', root: join(dir, 'new', 'films') });
    const stale = join(legacyUd(), 'films', 'film');
    appDb.sqlite.prepare('UPDATE projects SET abs_path = ? WHERE id = ?').run(stale, p.id);
    expect(svc.open(p.id).root).toBe(p.absPath);
    expect((appDb.sqlite.prepare('SELECT abs_path FROM projects WHERE id = ?').get(p.id) as { abs_path: string }).abs_path).toBe(stale);
  });

  it('opens a row elsewhere (custom root) where it is', () => {
    const svc = makeWith();
    const p = svc.create({ name: 'Film', root: join(dir, 'custom') });
    expect(svc.open(p.id).root).toBe(p.absPath);
  });
});

describe('open / close / lock', () => {
  it('open writes the lock, stamps the registry, starts heartbeat; close deletes the lock', () => {
    const svc = make();
    const p = svc.create({ name: 'Film', root: root() });
    clock += 10;
    const o = svc.open(p.id);
    expect(o.readOnly).toBe(false);
    expect(svc.current(p.id)).toBe(o);
    const lock = JSON.parse(readFileSync(join(p.absPath, LOCK_REL), 'utf8')) as Record<string, unknown>;
    expect(lock).toEqual({ appInstanceId: 'inst-1', hostname: 'host-a', pid: 100, openedAt: clock, heartbeatAt: clock, appVersion: '0.0.0-test' });
    expect(timers.pending.map((t) => t.ms)).toEqual([30_000]);
    expect(appDb.sqlite.prepare('SELECT last_opened_at FROM projects').get()).toEqual({ last_opened_at: clock });

    svc.close(p.id);
    expect(existsSync(join(p.absPath, LOCK_REL))).toBe(false);
    expect(svc.current(p.id)).toBeUndefined();
    expect(timers.pending).toHaveLength(0);
    svc.close(p.id); // idempotent
  });

  it('a second open from another app instance is blocked while the first holds the project', () => {
    const a = make({ instance: 'A', pid: 100 });
    const p = a.create({ name: 'Film', root: root() });
    a.open(p.id);
    alive.add(300);
    const b = make({ instance: 'B', pid: 300 });
    expect(errCode(() => b.open(p.id))).toBe('locked');
    expect(b.current(p.id)).toBeUndefined();
    a.close(p.id);
    expect(() => b.open(p.id)).not.toThrow();
  });

  it('takes over a lock left by a crashed instance (dead pid)', () => {
    const a = make({ instance: 'A', pid: 100 });
    const p = a.create({ name: 'Film', root: root() });
    a.open(p.id);
    alive.delete(100); // A crashed without releasing
    const b = make({ instance: 'B', pid: 300 });
    b.open(p.id);
    expect(JSON.parse(readFileSync(join(p.absPath, LOCK_REL), 'utf8'))).toMatchObject({ appInstanceId: 'B' });
  });

  it('open is re-entrant for the same service and does not rerun hooks', () => {
    let runs = 0;
    const counting = defineProjectHook({ id: 'count', onOpen: () => void runs++ });
    const svc = make({ hooks: [counting] });
    const p = svc.create({ name: 'Film', root: root() });
    const o1 = svc.open(p.id);
    expect(svc.open(p.id)).toBe(o1);
    expect(runs).toBe(1);
  });

  it('cleans tmp/ on open (crash-left atomic write temp files)', () => {
    const svc = make();
    const p = svc.create({ name: 'Film', root: root() });
    writeFileSync(join(p.absPath, 'tmp', 'film.md.abc123'), 'half');
    svc.open(p.id);
    expect(readdirSync(join(p.absPath, 'tmp'))).toEqual([]);
  });

  it('rejects unknown ids and flags a missing folder', () => {
    const svc = make();
    expect(errCode(() => svc.open('01HZZZZZZZZZZZZZZZZZZZZZZZ'))).toBe('invalid_request');
    const p = svc.create({ name: 'Film', root: root() });
    rmSync(p.absPath, { recursive: true });
    expect(errCode(() => svc.open(p.id))).toBe('invalid_request');
    expect(appDb.sqlite.prepare('SELECT missing FROM projects WHERE id = ?').get(p.id)).toEqual({ missing: 1 });
  });

  it('refuses a project.db that belongs to another project id', () => {
    const svc = make();
    const p = svc.create({ name: 'Film', root: root() });
    const db = openSqlite(join(p.absPath, 'project.db'));
    db.prepare("UPDATE project SET id = 'someone-else'").run();
    db.close();
    expect(errCode(() => svc.open(p.id))).toBe('invalid_request');
    expect(existsSync(join(p.absPath, LOCK_REL))).toBe(false);
  });

  it('opens a project from a newer Kine read-only and skips hooks (02 §7)', () => {
    let runs = 0;
    const counting = defineProjectHook({ id: 'count', onOpen: () => void runs++ });
    const svc = make({ hooks: [counting] });
    const p = svc.create({ name: 'Film', root: root() });
    const db = openSqlite(join(p.absPath, 'project.db'));
    db.prepare("INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('from-the-future', 99999999999999)").run();
    db.close();
    const o = svc.open(p.id);
    expect(o.readOnly).toBe(true);
    expect(runs).toBe(0);
    expect(() => o.db.sqlite.prepare("INSERT INTO kv (key, value_json) VALUES ('a','1')").run()).toThrow(/readonly/i);
  });

  it('pipeline-end-nodes: a project with a Shots node gets one Film and one Video editor on open, none twice, none without Shots, none read-only (A-10, m6)', () => {
    const ends = (id: string): number => (appDbCount(id));
    const svc = make({ hooks: [pipelineEnd] });
    const a = svc.create({ name: 'A', root: root() });
    const b = svc.create({ name: 'B', root: root() });
    for (const p of [a, b]) svc.close(p.id);
    svc.open(b.id);
    const dbB = openSqlite(join(b.absPath, 'project.db'));
    dbB.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('s','shots','root','shots:x','ready','none',1,1)").run();
    dbB.close();
    svc.close(b.id);
    svc.open(b.id);
    svc.close(b.id);
    svc.open(b.id);
    svc.close(b.id);
    svc.open(a.id);
    svc.close(a.id);
    expect(ends(b.absPath)).toBe(2);
    expect(ends(a.absPath)).toBe(0);
  });

  it('elements-node: open ensures the one Elements node for a project with a live subject, none without, none twice (DL-70)', () => {
    const svc = make({ hooks: [elementsNode] });
    const a = svc.create({ name: 'A', root: root() });
    const b = svc.create({ name: 'B', root: root() });
    for (const p of [a, b]) svc.close(p.id);
    const dbB = openSqlite(join(b.absPath, 'project.db'));
    dbB.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('old','sheet','root','sheet:x','ready','none',1,1)").run();
    dbB.prepare("INSERT INTO subject (id,kind,name,slug,fields_json,node_id) VALUES ('su','prop','Lamp','lamp','{}','old')").run();
    dbB.close();
    for (const p of [a, b, b]) {
      svc.open(p.id);
      svc.close(p.id);
    }
    const count = (path: string): number => {
      const d = openSqlite(join(path, 'project.db'));
      const n = (d.prepare("SELECT COUNT(*) AS c FROM node WHERE type = 'elements'").get() as { c: number }).c;
      d.close();
      return n;
    };
    expect(count(b.absPath)).toBe(1);
    expect(count(a.absPath)).toBe(0);
  });

  it('reports opened and closed to listeners, and a throwing listener does not break open', () => {
    const errors: unknown[] = [];
    const svc = createProjectService({
      appDb, clock: { now: () => clock }, timers, hub, migrationsFolder: join(migrations, 'project'),
      lockEnv: { appInstanceId: 'i', hostname: 'h', pid: 100, appVersion: 'v', isPidAlive: (p) => alive.has(p) },
      hooks: [], onListenerError: (e) => errors.push(e),
    });
    const p = svc.create({ name: 'Film', root: root() });
    const seen: string[] = [];
    svc.onOpened(() => {
      throw new Error('listener');
    });
    svc.onOpened((o) => seen.push(`open:${o.id}`));
    svc.onClosed((id) => seen.push(`close:${id}`));
    svc.open(p.id);
    svc.closeAll();
    expect(seen).toEqual([`open:${p.id}`, `close:${p.id}`]);
    expect(errors).toHaveLength(1);
  });
});

describe('interrupt-stale-nodes (04 §2 relaunch rule)', () => {
  it('turns preparing/working nodes into interrupted on open and emits node.upserted', () => {
    const svc = make();
    const p = svc.create({ name: 'Film', root: root() });
    const db = openSqlite(join(p.absPath, 'project.db'));
    const ins = db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES (?,?,'root',?,?,'none',1,1)");
    ins.run('np', 'scenes', 'scenes:v1', 'preparing');
    ins.run('nw', 'script', 'script', 'working');
    ins.run('nr', 'sheet', 'sheet', 'ready');
    ins.run('nf', 'idea', 'idea', 'failed');
    db.close();

    clock += 99;
    const o = svc.open(p.id);
    const states = Object.fromEntries((o.db.sqlite.prepare('SELECT id, state FROM node').all() as { id: string; state: string }[]).map((r) => [r.id, r.state]));
    expect(states).toEqual({ np: 'interrupted', nw: 'interrupted', nr: 'ready', nf: 'failed' });
    const n = o.db.sqlite.prepare("SELECT state_reason_json, updated_at FROM node WHERE id = 'np'").get() as { state_reason_json: string; updated_at: number };
    expect(JSON.parse(n.state_reason_json)).toMatchObject({ code: 'interrupted', retryable: true });
    expect(n.updated_at).toBe(clock);
    const evs = o.events.store.readAfter(0, 10);
    expect(evs.map((e) => [e.type, e.entityId, (e.data as { state: string }).state])).toEqual([
      ['node.upserted', 'np', 'interrupted'],
      ['node.upserted', 'nw', 'interrupted'],
    ]);
  });

  it('does nothing when no node is in flight', () => {
    const svc = make();
    const p = svc.create({ name: 'Film', root: root() });
    const o = svc.open(p.id);
    expect(o.events.store.readAfter(0, 10)).toEqual([]);
  });
});

describe('project stream wiring', () => {
  it('attaches the project event log to the hub as project:<id>; closing detaches it', () => {
    const svc = make({ hub });
    const p = svc.create({ name: 'Film', root: root() });
    const o = svc.open(p.id);
    const got: Event[] = [];
    const sink: HubSink = { send: (m) => void (m.kind === 'frame' && got.push(...m.events)) };
    hub.subscribe(`project:${p.id}`, null, sink);
    o.tx((tx) => {
      tx.sqlite.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','script','root','script','ready','none',1,1)").run();
      o.events.emit([{ type: 'node.upserted', entityId: 'n', data: { state: 'ready' } }]);
    });
    timers.pending.splice(0).forEach((t) => t.cb());
    expect(got.map((e) => e.type)).toEqual(['node.upserted']);
    svc.close(p.id);
    expect(() => hub.subscribe(`project:${p.id}`, null, sink)).toThrow(/unknown stream/);
  });

  it('tx rolls back db writes and drops staged events when the body throws', () => {
    const svc = make();
    const p = svc.create({ name: 'Film', root: root() });
    const o = svc.open(p.id);
    expect(() =>
      o.tx((tx) => {
        tx.sqlite.prepare("INSERT INTO kv (key, value_json) VALUES ('a','1')").run();
        o.events.emit([{ type: 'node.upserted', entityId: 'n', data: { state: 'ready' } }]);
        throw new Error('x');
      }),
    ).toThrow('x');
    expect(o.db.sqlite.prepare('SELECT COUNT(*) AS n FROM kv').get()).toEqual({ n: 0 });
    expect(o.events.store.lastSeq()).toBe(0);
  });
});

describe('hooks discovery', () => {
  it('runs hooks in file-name order and rejects duplicate ids', () => {
    const h = (id: string): { hook: ProjectHook } => ({ hook: defineProjectHook({ id }) });
    expect(buildHooks({ './hooks/b.ts': h('b'), './hooks/a.ts': h('a'), './hooks/c.ts': {} }).map((x) => x.id)).toEqual(['a', 'b']);
    expect(() => buildHooks({ './hooks/a.ts': h('x'), './hooks/b.ts': h('x') })).toThrow(/duplicate/);
  });
});

describe('creating the projects folder on demand', () => {
  it('creates missing parent folders', () => {
    const deep = join(root(), 'a', 'b');
    mkdirSync(join(root(), 'a'), { recursive: true });
    expect(make().create({ name: 'F', root: deep }).absPath).toBe(join(resolve(deep), 'f'));
  });
});

describe('import and locate (DL-96)', () => {
  const copyOf = (src: string, name: string): string => {
    const d = join(dir, name);
    mkdirSync(d, { recursive: true });
    const from = openSqlite(join(src, 'project.db'));
    from.prepare('VACUUM INTO ?').run(join(d, 'project.db'));
    from.close();
    return d;
  };
  const edit = (d: string, sql: string, ...args: unknown[]): void => {
    const db = openSqlite(join(d, 'project.db'));
    db.prepare(sql).run(...args);
    db.close();
  };
  const reason = (fn: () => unknown): string => {
    try {
      fn();
    } catch (e) {
      return (e as KineErrorException).kine.message;
    }
    return 'none';
  };
  const registered = (): number => (appDb.sqlite.prepare('SELECT COUNT(*) AS n FROM projects').get() as { n: number }).n;

  it('registers a film folder from elsewhere, which then opens with the same name', () => {
    const svc = make();
    const p = svc.create({ name: 'Orig', root: root() });
    const copy = copyOf(p.absPath, 'copy');
    appDb.sqlite.prepare('DELETE FROM projects').run();
    const r = svc.importFilm(copy);
    expect(r).toEqual({ id: p.id, registered: true });
    expect(svc.open(r.id).root).toBe(copy);
  });

  it('refuses a film already listed and present, leaving the registry unchanged', () => {
    const svc = make();
    const p = svc.create({ name: 'Orig', root: root() });
    expect(reason(() => svc.importFilm(copyOf(p.absPath, 'copy')))).toBe('This film is already in your list');
    expect(registered()).toBe(1);
    const row = appDb.sqlite.prepare('SELECT abs_path, missing FROM projects').get() as { abs_path: string; missing: number };
    expect(row.abs_path).toBe(p.absPath);
    expect(row.missing).toBe(0);
  });

  it('points to Locate… when the listed film is missing, registry untouched', () => {
    const svc = make();
    const p = svc.create({ name: 'Orig', root: root() });
    const copy = copyOf(p.absPath, 'copy');
    appDb.sqlite.prepare('UPDATE projects SET missing = 1').run();
    expect(reason(() => svc.importFilm(copy))).toBe(
      'This film is already in your list. Its folder is missing: use Locate… on it to link this folder.',
    );
    expect(registered()).toBe(1);
    const row = appDb.sqlite.prepare('SELECT abs_path, missing FROM projects').get() as { abs_path: string; missing: number };
    expect(row.abs_path).toBe(p.absPath);
    expect(row.missing).toBe(1);
  });

  it('refuses a newer schema, an outside rel_path, invalid JSON and a folder without project.db; registers nothing', () => {
    const svc = make();
    const p = svc.create({ name: 'Orig', root: root() });
    appDb.sqlite.prepare('DELETE FROM projects').run();
    const newer = copyOf(p.absPath, 'newer');
    edit(newer, "INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('future', 9999999999999)");
    expect(reason(() => svc.importFilm(newer))).toContain('newer version');
    const outside = copyOf(p.absPath, 'outside');
    edit(outside, "INSERT INTO script_version (id, version, source, rel_path, sha256, created_at) VALUES ('s1', 1, 'pasted', '../escape.md', 'x', 1)");
    expect(reason(() => svc.importFilm(outside))).toContain('outside the film folder');
    const absolute = copyOf(p.absPath, 'absolute');
    edit(absolute, "INSERT INTO script_version (id, version, source, rel_path, sha256, created_at) VALUES ('s1', 1, 'pasted', '/etc/passwd', 'x', 1)");
    expect(reason(() => svc.importFilm(absolute))).toContain('outside the film folder');
    const badJson = copyOf(p.absPath, 'badjson');
    edit(badJson, "UPDATE project SET settings_json = '{nope'");
    expect(reason(() => svc.importFilm(badJson))).toContain('invalid JSON');
    mkdirSync(join(dir, 'empty'));
    expect(reason(() => svc.importFilm(join(dir, 'empty')))).toContain('no project.db');
    expect(registered()).toBe(0);
  });

  it('migrates a copy first: an older film folder is left untouched until it opens', () => {
    const svc = make();
    const p = svc.create({ name: 'Orig', root: root() });
    appDb.sqlite.prepare('DELETE FROM projects').run();
    const old = copyOf(p.absPath, 'old');
    edit(old, 'DELETE FROM __drizzle_migrations WHERE id = (SELECT MAX(id) FROM __drizzle_migrations)');
    const before = readFileSync(join(old, 'project.db'));
    // the last migration cannot re-run on a database that already has its effects, so the import is refused rather than half-applied
    reason(() => svc.importFilm(old));
    expect(readFileSync(join(old, 'project.db')).equals(before)).toBe(true);
    expect(readdirSync(old).filter((n) => n.includes('.bak-'))).toEqual([]);
  });

  it('locate updates the path and clears missing; a different film id is refused', () => {
    const svc = make();
    const a = svc.create({ name: 'A', root: root() });
    const b = svc.create({ name: 'B', root: root() });
    appDb.sqlite.prepare('UPDATE projects SET missing = 1 WHERE id = ?').run(a.id);
    const moved = copyOf(a.absPath, 'moved');
    expect(reason(() => svc.locate(b.id, moved))).toContain('different film');
    svc.locate(a.id, moved);
    expect(appDb.sqlite.prepare('SELECT abs_path, missing FROM projects WHERE id = ?').get(a.id)).toEqual({ abs_path: moved, missing: 0 });
    expect(svc.open(a.id).root).toBe(moved);
  });
});
