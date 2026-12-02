// look.lock (S2-T06; 04 §7, W14, Q-2-26, Q-2-27). The derived look on look.update is not built (U11).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { discoverCommands } from '../registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-lock-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  starts: [string, string][];
  noted: string[];
}

async function boot(name = 'Gen'): Promise<Rig> {
  const listeners = new Set<(m: unknown) => void>();
  const sent: Envelope[] = [];
  const transport: Transport = {
    onMessage: (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    post: (m) => void sent.push(m as Envelope),
    onReset: () => () => undefined,
  };
  const timers: Timers = { setTimeout: () => ({}), clearTimeout: () => undefined };
  const host = { process: { spawn: () => Promise.reject(new Error('no')) }, clock: { now: () => 5000 }, timers, transport } as unknown as HostPorts;
  let projects!: ProjectService;
  const starts: [string, string][] = [];
  const noted: string[] = [];
  const probe = defineModule({
    id: 'probe',
    dependsOn: ['project'],
    init: (c) => {
      projects = c.get('projects');
      c.provide('identityRegistration', {
        start: (p: string, l: string) => (starts.push([p, l]), { identityId: 'i', status: 'pending' as const }),
        noteError: (where: string, e: unknown) => void noted.push(`${where}: ${(e as Error).message}`),
        stats: () => ({ errors: 0, lastError: undefined }),
        stop: () => undefined,
      });
    },
  });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [appDbModule, catalogModule, projectModule, probe],
  });
  engines.push(engine);
  const send = (m: unknown): void => listeners.forEach((cb) => cb(m));
  const call = async (kind: 'command' | 'query', type: string, payload: unknown, stream: string): Promise<Result> => {
    const id = ulid();
    send({ kind, id, clientId: LOCAL_DESKTOP_CLIENT_ID, stream, type, payload, ...(kind === 'command' ? { sentAt: 1 } : {}) });
    for (let i = 0; i < 100; i++) {
      const r = sent.find((m): m is Result => m.kind === 'result' && m.id === id);
      if (r) return r;
      await new Promise((res) => setTimeout(res, 2));
    }
    throw new Error(`no result for ${type}`);
  };
  const created = (await call('command', 'project.create', { name }, 'app') as Extract<Result, { ok: true }>).data as { id: string };
  await call('command', 'project.open', { id: created.id }, 'app');
  const open = projects.current(created.id)!;
  const stream = `project:${created.id}`;
  return {
    projectId: created.id,
    starts,
    noted,
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}


const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);
const message = (r: Result) => (r.ok ? '' : r.error.message);
const eventTypes = (r: Rig): string[] => rows(r, 'SELECT type FROM event ORDER BY seq').map((x) => x['type'] as string);

interface Created { subjectId: string; nodeId: string; lookId: string; cardId: string }
const createSubject = (r: Rig, kind: 'character' | 'prop' | 'location', name: string) => r.ok<Created>('subject.create', { kind, name });

function useLook(r: Rig, c: Created): void {
  const sql = r.open.db.sqlite;
  sql.exec("INSERT OR IGNORE INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
  const shotId = ulid();
  sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?, 'sc', 'a0', 'SH01', 5, '{}')").run(shotId);
  sql.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run(shotId, c.subjectId, c.lookId);
}

/** A take of the look's sheet card with an asset, in `status`. */
function addTake(r: Rig, c: Created, status = 'ready'): { takeId: string; assetId: string } {
  const sql = r.open.db.sqlite;
  const assetId = ulid();
  const takeId = ulid();
  sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES (?,'image','sheet',?,'ready','generated',1)").run(assetId, `sheets/x/${assetId}.png`);
  sql.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES (?,?,?,'standard','{}',?,?,1)").run(
    takeId, c.cardId, (sql.prepare('SELECT COUNT(*) AS n FROM take').get() as { n: number }).n + 1, status, assetId,
  );
  return { takeId, assetId };
}

describe('look.lock', () => {
  it('is registered on the project stream', () => {
    expect(discoverCommands().get('look.lock')?.stream).toBe('project');
  });

  it('lock sets the asset, locked_at and the selected take, and emits look.upserted + card.upserted', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const t = addTake(r, c);
    const before = eventTypes(r).length;
    expect(await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId })).toEqual({ lookId: c.lookId, locked: true });
    expect(rows(r, 'SELECT locked_sheet_asset_id AS a, locked_at AS at FROM look WHERE id = ?', c.lookId)[0]).toEqual({ a: t.assetId, at: 5000 });
    expect(rows(r, 'SELECT selected_take_id AS s FROM card WHERE id = ?', c.cardId)[0]).toEqual({ s: t.takeId });
    expect(eventTypes(r).slice(before)).toEqual(['look.upserted', 'card.upserted']);
    const ev = rows(r, "SELECT payload_json AS d FROM event WHERE type = 'look.upserted' ORDER BY seq DESC LIMIT 1")[0]!;
    expect(JSON.parse(ev['d'] as string)).toMatchObject({ locked_sheet_asset_id: t.assetId, locked_at: 5000 });
    expect(r.starts).toEqual([]);
  });

  it('lock on a non-ready take, a foreign take or an unknown id is rejected and changes nothing', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const other = await createSubject(r, 'character', 'Bo');
    const gen = addTake(r, c, 'generating');
    const foreign = addTake(r, other);
    for (const [lookId, takeId] of [[c.lookId, gen.takeId], [c.lookId, foreign.takeId], [c.lookId, ulid()], [ulid(), gen.takeId]] as const) {
      expect(code(await r.call('look.lock', { action: 'lock', lookId, takeId, registerIdentity: true }))).toBe('invalid_request');
    }
    expect(rows(r, 'SELECT locked_at FROM look WHERE id = ?', c.lookId)[0]!['locked_at']).toBeNull();
    expect(r.starts).toEqual([]);
  });

  it('a companion version cannot be locked as the look sheet', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const sql = r.open.db.sqlite;
    const comp = ulid();
    sql.prepare("INSERT INTO card (id,node_id,kind,look_id,take_count) VALUES (?,?,'sheet_companion',?,0)").run(comp, c.nodeId, c.lookId);
    const t = addTake(r, c);
    sql.prepare('UPDATE take SET card_id = ? WHERE id = ?').run(comp, t.takeId);
    const res = await r.call('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId });
    expect(code(res)).toBe('invalid_request');
    expect(message(res)).toBe('Only a main sheet version can be used for the look');
    expect(rows(r, 'SELECT locked_at FROM look WHERE id = ?', c.lookId)[0]!['locked_at']).toBeNull();
  });

  it('locking an already locked look is `locked`', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const t = addTake(r, c);
    await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId });
    expect(code(await r.call('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId }))).toBe('locked');
  });

  it('replacing a locked sheet in use needs confirm; with it the asset changes, shots are returned, requests stay', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const a = addTake(r, c);
    const b = addTake(r, c);
    await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: a.takeId });
    useLook(r, c);
    const before = rows(r, 'SELECT id, request_json FROM take ORDER BY id');
    const refused = await r.call('look.lock', { action: 'lock', lookId: c.lookId, takeId: b.takeId });
    expect(code(refused)).toBe('locked');
    expect(message(refused)).toMatch(/1 shot/);
    expect(rows(r, 'SELECT locked_sheet_asset_id AS a FROM look')[0]!['a']).toBe(a.assetId);
    const shotIds = rows(r, 'SELECT shot_id AS s FROM shot_look').map((x) => x['s']);
    const done = await r.ok<{ locked: boolean; affectedShotIds: string[] }>('look.lock', { action: 'lock', lookId: c.lookId, takeId: b.takeId, confirm: true });
    expect(done.locked).toBe(true);
    expect(done.affectedShotIds).toEqual(shotIds);
    expect(rows(r, 'SELECT locked_sheet_asset_id AS a FROM look')[0]!['a']).toBe(b.assetId);
    expect(rows(r, 'SELECT id, request_json FROM take ORDER BY id')).toEqual(before);
    expect(code(await r.call('look.lock', { action: 'unlock', lookId: c.lookId }))).toBe('locked');
    const other = await createSubject(r, 'character', 'Bo');
    const foreign = addTake(r, other);
    expect(code(await r.call('look.lock', { action: 'lock', lookId: c.lookId, takeId: foreign.takeId, confirm: true }))).toBe('invalid_request');
  });

  it('registration runs once, after commit, only for character looks when requested (Q-2-27)', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const t = addTake(r, c);
    await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId, registerIdentity: true });
    expect(r.starts).toEqual([[r.projectId, c.lookId]]);
    const p = await createSubject(r, 'prop', 'Lamp');
    const pt = addTake(r, p);
    await r.ok('look.lock', { action: 'lock', lookId: p.lookId, takeId: pt.takeId, registerIdentity: true });
    expect(r.starts).toHaveLength(1);
  });

  it('a failing registration does not undo the lock', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const t = addTake(r, c);
    r.starts.push = () => { throw new Error('boom'); };
    expect(await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId, registerIdentity: true })).toEqual({ lookId: c.lookId, locked: true });
    expect(rows(r, 'SELECT locked_at FROM look')[0]!['locked_at']).toBe(5000);
    expect(r.noted).toEqual(['look.lock registration start: boom']);
  });

  it('unlock clears the lock when unused; while used it is `locked` naming the shots', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const t = addTake(r, c);
    await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId });
    useLook(r, c);
    const res = await r.call('look.lock', { action: 'unlock', lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(message(res)).toMatch(/1 shot/);
    expect(message(res)).toMatch(/another look/);
    r.open.db.sqlite.exec('DELETE FROM shot_look');
    expect(await r.ok('look.lock', { action: 'unlock', lookId: c.lookId })).toEqual({ lookId: c.lookId, locked: false });
    expect(rows(r, 'SELECT locked_sheet_asset_id AS a, locked_at AS at FROM look')[0]).toEqual({ a: null, at: null });
    expect(code(await r.call('look.lock', { action: 'unlock', lookId: ulid() }))).toBe('invalid_request');
  });

  it('unlock is `locked` while an approved scene uses the look, and succeeds for an unapproved scene link', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const t = addTake(r, c);
    await r.ok('look.lock', { action: 'lock', lookId: c.lookId, takeId: t.takeId });
    const sql = r.open.db.sqlite;
    sql.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
    sql.prepare('INSERT INTO scene_subject (scene_id,subject_id,look_id) VALUES (?,?,?)').run('sc', c.subjectId, c.lookId);
    sql.exec("UPDATE scene SET approved_at = 9 WHERE id = 'sc'");
    const res = await r.call('look.lock', { action: 'unlock', lookId: c.lookId });
    expect(code(res)).toBe('locked');
    expect(message(res)).toMatch(/1 approved scene.*add a new variant/);
    expect(rows(r, 'SELECT locked_sheet_asset_id AS a FROM look')[0]).toEqual({ a: t.assetId });
    // Not approved: a live link does not hold the lock.
    sql.exec("UPDATE scene SET approved_at = NULL WHERE id = 'sc'");
    expect(await r.ok('look.lock', { action: 'unlock', lookId: c.lookId })).toEqual({ lookId: c.lookId, locked: false });
  });

  it('unlocking an unlocked look is a no-op', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const before = eventTypes(r).length;
    expect(await r.ok('look.lock', { action: 'unlock', lookId: c.lookId })).toEqual({ lookId: c.lookId, locked: false });
    expect(eventTypes(r).length).toBe(before);
  });
});
