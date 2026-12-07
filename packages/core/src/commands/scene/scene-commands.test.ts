// scene.create|update|delete|reorder (Task 1.23): fractional keys, fixed folders, 04 §7 lock rules.
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, type Envelope } from '@kine/schema';
import appDbModule from '../../app/app-db.module';
import catalogModule from '../../catalog.module';
import { createEngine, type Engine } from '../../engine';
import type { HostPorts, Timers, Transport } from '../../host/ports';
import { defineModule } from '../../modules';
import projectModule from '../../project/project.module';
import type { OpenProject, ProjectService } from '../../project/service';
import { orderKeysBetween } from '../../domain/order-key';
import { discoverCommands } from '../registry';
import { buildV2Db, REAL_PROJECT_MIGRATIONS } from '../../project/__fixtures__/v2-db';
import { openProjectDb } from '../../project/db';
import { upsertStage } from '../../stages/repo';
import { createFakeBackend, type FakeBackend } from '../../llm/backends/fake';
import { createStepRunner } from '../../llm/runner';
import { discoverSteps } from '../../llm/steps/registry';

type Result = Extract<Envelope, { kind: 'result' }>;
const migrations = resolve(__dirname, '../../../../../migrations');
let dir: string;
const engines: Engine[] = [];
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-scene-'))));
afterEach(async () => {
  for (const e of engines.splice(0)) await e.stop();
  rmSync(dir, { recursive: true, force: true });
});

interface Rig {
  projectId: string;
  open: OpenProject;
  call(type: string, payload: unknown): Promise<Result>;
  ok<T>(type: string, payload: unknown): Promise<T>;
  query<T>(type: string, payload: unknown): Promise<T>;
}

async function boot(name = 'Gen', backend?: FakeBackend): Promise<Rig> {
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
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
  const engine = await createEngine({
    paths: { userData: join(dir, 'ud'), projectsRoot: join(dir, 'projects'), resources: dir, temp: dir, migrations },
    host,
    boot: { devFlags: [], testMode: true },
    modules: [
      appDbModule, catalogModule, projectModule, probe,
      ...(backend === undefined
        ? []
        : [
            defineModule({
              id: 'llm-runner',
              dependsOn: ['project'],
              init(ctx) {
                const runner = createStepRunner({ backend: () => backend, steps: discoverSteps(), clock: ctx.host.clock, timers: ctx.host.timers });
                runner.attach(ctx.get('projects'));
                ctx.provide('llmRunner', runner);
              },
            }),
          ]),
    ],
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
    open,
    call: (type, payload) => call('command', type, payload, stream),
    async query<T>(type: string, payload: unknown) {
      const r = await call('query', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code}`);
      return r.data as T;
    },
    async ok<T>(type: string, payload: unknown) {
      const r = await call('command', type, payload, stream);
      if (!r.ok) throw new Error(`${type} failed: ${r.error.code} ${r.error.message}`);
      return r.data as T;
    },
  };
}


const rows = (r: Rig, sql: string, ...args: unknown[]) => r.open.db.sqlite.prepare(sql).all(...args) as Record<string, unknown>[];
const code = (r: Result) => (r.ok ? 'ok' : r.error.code);

/** A ready scenes node with `n` scenes written the way extraction writes them (fractional keys, fixed folders). */
function seed(r: Rig, n: number, opts: { approval?: string; state?: string } = {}): { nodeId: string; ids: string[] } {
  const sql = r.open.db.sqlite;
  const nodeId = ulid();
  sql
    .prepare(
      `INSERT INTO node (id, type, canvas, ref_id, idem_key, state, approval, x, y, created_at, updated_at)
       VALUES (?, 'scenes', 'root', NULL, 'scenes:seed', ?, ?, 600, 0, 1, 1)`,
    )
    .run(nodeId, opts.state ?? 'ready', opts.approval ?? 'none');
  const keys = orderKeysBetween(null, null, n);
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const id = ulid();
    ids.push(id);
    sql
      .prepare('INSERT INTO scene (id, order_key, folder_name, slugline, summary, est_duration_sec) VALUES (?,?,?,?,?,?)')
      .run(id, keys[i], `S${String(i + 1).padStart(3, '0')}_room`, `INT. ROOM ${i + 1}`, `Summary ${i + 1}`, 30);
  }
  return { nodeId, ids };
}
const order = (r: Rig): string[] => rows(r, 'SELECT id FROM scene ORDER BY order_key').map((x) => x['id'] as string);
const eventTypes = (r: Rig): string[] => rows(r, 'SELECT type FROM event ORDER BY seq').map((x) => x['type'] as string);

describe('scene commands', () => {
  it('are registered on the project stream with schemas', () => {
    for (const t of ['scene.create', 'scene.update', 'scene.delete', 'scene.reorder', 'scene.approve']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t]).toBeDefined();
    }
  });

  it('has no scenes.approve: the list approval left the engine (S2-T11b)', () => {
    expect(discoverCommands().has('scenes.approve')).toBe(false);
    expect(commandSchemas['scenes.approve']).toBeUndefined();
  });

  it('create sets script_version_id to the locked script version, else the approved one, else NULL (S2-T05)', async () => {
    const r = await boot();
    const sql = r.open.db.sqlite;
    const none = (await r.ok<{ id: string }>('scene.create', {})).id;
    sql.prepare("INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES ('sv1',1,'pasted','script/v1.md','h',1,7)").run();
    const approved = (await r.ok<{ id: string }>('scene.create', {})).id;
    sql.prepare("INSERT INTO script_version (id,version,source,rel_path,sha256,created_at) VALUES ('sv2',2,'pasted','script/v2.md','h',2)").run();
    sql.prepare("UPDATE project SET script_locked_version_id = 'sv2'").run();
    const locked = (await r.ok<{ id: string }>('scene.create', {})).id;
    const v = (id: string) => rows(r, 'SELECT script_version_id AS v FROM scene WHERE id = ?', id)[0]!['v'];
    expect([v(none), v(approved), v(locked)]).toEqual([null, 'sv1', 'sv2']);
  });

  it('create never reuses a scene folder number (high-water mark, PL-27)', async () => {
    const folder = (id: string) => rows(r0, 'SELECT folder_name AS f FROM scene WHERE id = ?', id)[0]!['f'] as string;
    const r0 = await boot();
    const a = (await r0.ok<{ id: string }>('scene.create', {})).id;
    const b = (await r0.ok<{ id: string }>('scene.create', {})).id;
    expect([folder(a), folder(b)].map((f) => f.slice(0, 4))).toEqual(['S001', 'S002']);
    await r0.ok('scene.delete', { id: b });
    const c = (await r0.ok<{ id: string }>('scene.create', {})).id;
    expect(folder(c).slice(0, 4)).toBe('S003');
    expect(rows(r0, "SELECT value_json AS v FROM kv WHERE key = 'scene.folderHighWater'")[0]!['v']).toBe('3');
  });

  it('create with living rows S01, S04 and no key gives S05; a disk folder S07_x with no row gives S08', async () => {
    const r1 = await boot();
    const sql = r1.open.db.sqlite;
    seed(r1, 1);
    sql.prepare('INSERT INTO scene (id, order_key, folder_name) VALUES (?,?,?)').run(ulid(), 'zz', 'S004_b');
    const n = (await r1.ok<{ id: string }>('scene.create', {})).id;
    expect((rows(r1, 'SELECT folder_name AS f FROM scene WHERE id = ?', n)[0]!['f'] as string).slice(0, 4)).toBe('S005');
    mkdirSync(join(r1.open.root, 'scenes', 'S007_x'), { recursive: true });
    const m = (await r1.ok<{ id: string }>('scene.create', {})).id;
    expect((rows(r1, 'SELECT folder_name AS f FROM scene WHERE id = ?', m)[0]!['f'] as string).slice(0, 4)).toBe('S008');
  });

  it('create inserts at the end, the front and after a scene with one new row each', async () => {
    const r = await boot();
    const { ids } = seed(r, 2);
    const before = rows(r, 'SELECT id, order_key FROM scene');
    const end = (await r.ok<{ id: string }>('scene.create', { slugline: 'EXT. YARD' })).id;
    const front = (await r.ok<{ id: string }>('scene.create', { after: null })).id;
    const mid = (await r.ok<{ id: string }>('scene.create', { after: ids[0] })).id;
    expect(order(r)).toEqual([front, ids[0], mid, ids[1], end]);
    // The old rows' keys never change (02 §1: an insert writes one row).
    for (const b of before) expect(rows(r, 'SELECT order_key FROM scene WHERE id = ?', b['id'])[0]!['order_key']).toBe(b['order_key']);
    const row = rows(r, 'SELECT * FROM scene WHERE id = ?', front)[0]!;
    expect(row).toMatchObject({ slugline: null, summary: null, est_duration_sec: null, shots_node_id: null });
    expect(eventTypes(r).filter((t) => t === 'scene.upserted')).toHaveLength(3);
  });

  it('create gives each scene a unique fixed folder name', async () => {
    const r = await boot();
    seed(r, 2);
    const a = (await r.ok<{ id: string }>('scene.create', { slugline: 'INT. KITCHEN - DAY' })).id;
    const b = (await r.ok<{ id: string }>('scene.create', {})).id;
    const folder = (id: string) => rows(r, 'SELECT folder_name FROM scene WHERE id = ?', id)[0]!['folder_name'];
    expect(folder(a)).toBe('S003_kitchen-day');
    expect(folder(b)).toBe('S004_scene');
    expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'scene'", a)).toEqual([{ status: 'draft' }]);
    await r.ok('scene.delete', { id: a });
    expect(rows(r, 'SELECT id FROM stage_record WHERE subject_id = ?', a)).toEqual([]);
    const c = (await r.ok<{ id: string }>('scene.create', {})).id;
    expect(folder(c)).toBe('S005_scene');
  });

  it('create and update reject an unknown neighbour or id', async () => {
    const r = await boot();
    seed(r, 1);
    expect(code(await r.call('scene.create', { after: ulid() }))).toBe('invalid_request');
    expect(code(await r.call('scene.update', { id: ulid(), slugline: 'x' }))).toBe('invalid_request');
    expect(code(await r.call('scene.delete', { id: ulid() }))).toBe('invalid_request');
    expect(code(await r.call('scene.reorder', { id: ulid(), after: null }))).toBe('invalid_request');
  });

  it('update changes only the given fields, blank text becomes missing, the folder stays', async () => {
    const r = await boot();
    const { ids } = seed(r, 1);
    await r.ok('scene.update', { id: ids[0], slugline: 'INT. NEW PLACE', estDurationSec: 90 });
    expect(rows(r, 'SELECT * FROM scene')[0]).toMatchObject({ slugline: 'INT. NEW PLACE', summary: 'Summary 1', est_duration_sec: 90, folder_name: 'S001_room' });
    await r.ok('scene.update', { id: ids[0], summary: '   ', estDurationSec: null });
    expect(rows(r, 'SELECT * FROM scene')[0]).toMatchObject({ slugline: 'INT. NEW PLACE', summary: null, est_duration_sec: null, folder_name: 'S001_room' });
    const upserts = rows(r, "SELECT payload_json FROM event WHERE type = 'scene.upserted'").map((e) => JSON.parse(e['payload_json'] as string));
    expect(upserts.at(-1)).toEqual({ summary: null, est_duration_sec: null });
  });

  it('an unapproved scene with a shots node locks only the duration and the delete; slugline and summary still change (04 §7)', async () => {
    const r = await boot();
    const { ids } = seed(r, 1);
    r.open.db.sqlite.prepare('UPDATE scene SET shots_node_id = ? WHERE id = ?').run(ulid(), ids[0]);
    expect(rows(r, 'SELECT approved_at FROM scene')[0]!['approved_at']).toBeNull();
    expect(code(await r.call('scene.update', { id: ids[0], estDurationSec: 5 }))).toBe('locked');
    expect(rows(r, 'SELECT est_duration_sec FROM scene')[0]!['est_duration_sec']).toBe(30);
    await r.ok('scene.update', { id: ids[0], slugline: 'INT. RENAMED', summary: 'New summary' });
    expect(rows(r, 'SELECT slugline, folder_name FROM scene')[0]).toEqual({ slugline: 'INT. RENAMED', folder_name: 'S001_room' });
    expect(code(await r.call('scene.delete', { id: ids[0] }))).toBe('locked');
    expect(rows(r, 'SELECT id FROM scene')).toHaveLength(1);
  });

  it('a scene with a shots node refuses every edit, slugline and summary included (W19, S2-T09)', async () => {
    const r = await boot();
    const { ids } = seed(r, 1);
    r.open.db.sqlite.prepare('UPDATE scene SET shots_node_id = ?, approved_at = 5 WHERE id = ?').run(ulid(), ids[0]);
    expect(code(await r.call('scene.update', { id: ids[0], estDurationSec: 5 }))).toBe('locked');
    expect(code(await r.call('scene.update', { id: ids[0], slugline: 'INT. RENAMED', summary: 'New summary' }))).toBe('locked');
    expect(rows(r, 'SELECT slugline, summary, est_duration_sec FROM scene')[0]).toEqual({ slugline: 'INT. ROOM 1', summary: 'Summary 1', est_duration_sec: 30 });
    expect(code(await r.call('scene.delete', { id: ids[0] }))).toBe('locked');
    expect(rows(r, 'SELECT id FROM scene')).toHaveLength(1);
  });

  it('delete removes the row and announces it', async () => {
    const r = await boot();
    const { ids } = seed(r, 3);
    await r.ok('scene.delete', { id: ids[1] });
    expect(order(r)).toEqual([ids[0], ids[2]]);
    expect(eventTypes(r)).toContain('scene.removed');
  });

  it('reorder writes one row, keeps the folder and announces the new key', async () => {
    const r = await boot();
    const { ids } = seed(r, 4);
    const before = new Map(rows(r, 'SELECT id, order_key, folder_name FROM scene').map((x) => [x['id'] as string, x]));
    const out = await r.ok<{ orderKey: string }>('scene.reorder', { id: ids[0], after: ids[2] });
    expect(order(r)).toEqual([ids[1], ids[2], ids[0], ids[3]]);
    for (const row of rows(r, 'SELECT id, order_key, folder_name FROM scene')) {
      const old = before.get(row['id'] as string)!;
      expect(row['folder_name']).toBe(old['folder_name']);
      if (row['id'] !== ids[0]) expect(row['order_key']).toBe(old['order_key']);
      else expect(row['order_key']).toBe(out.orderKey);
    }
    await r.ok('scene.reorder', { id: ids[3], after: null });
    expect(order(r)[0]).toBe(ids[3]);
    await r.ok('scene.reorder', { id: ids[3], after: ids[0] });
    expect(order(r)).toEqual([ids[1], ids[2], ids[0], ids[3]]);
    const last = rows(r, "SELECT payload_json FROM event WHERE type = 'scene.reordered'").map((e) => JSON.parse(e['payload_json'] as string));
    expect(last).toHaveLength(3);
    expect(last.at(-1)).toEqual({ order_key: rows(r, 'SELECT order_key FROM scene WHERE id = ?', ids[3])[0]!['order_key'] });
  });

  it('reorder after itself, or onto its own place, is a no-op that answers its key', async () => {
    const r = await boot();
    const { ids } = seed(r, 3);
    const key = rows(r, 'SELECT order_key FROM scene WHERE id = ?', ids[1])[0]!['order_key'];
    expect((await r.ok<{ orderKey: string }>('scene.reorder', { id: ids[1], after: ids[1] })).orderKey).toBe(key);
    expect((await r.ok<{ orderKey: string }>('scene.reorder', { id: ids[1], after: ids[0] })).orderKey).toBe(key);
    expect(order(r)).toEqual(ids);
    expect(eventTypes(r)).not.toContain('scene.reordered');
  });

  // S2-T11a: the inline edit, delete, reorder and list-approval UI left the Scenes node (U24); the engine commands stay and
  // the flows `scenes.spec.ts` ran against them are carried here: every result is read back after the engine stops and the
  // project directory is opened again (the relaunch).
  it('scene.update, scene.delete, scene.reorder persist across closing and reopening the project folder', async () => {
    const r = await boot();
    const { ids } = seed(r, 4);
    await r.ok('scene.update', { id: ids[0], slugline: 'INT. EDITED', summary: 'New summary', estDurationSec: 45 });
    await r.ok('scene.delete', { id: ids[3] });
    await r.ok('scene.reorder', { id: ids[2], after: null });
    const root = r.open.root;
    await engines.pop()!.stop();

    const db = openProjectDb(root, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
    try {
      const scenes = db.sqlite.prepare('SELECT id, slugline, summary, est_duration_sec FROM scene ORDER BY order_key').all() as Record<string, unknown>[];
      expect(scenes.map((s) => s['id'])).toEqual([ids[2], ids[0], ids[1]]);
      expect(scenes.find((s) => s['id'] === ids[0])).toMatchObject({ slugline: 'INT. EDITED', summary: 'New summary', est_duration_sec: 45 });
    } finally {
      db.close();
    }
  });

  describe('scene.generateVideos (W20, R6, C5, C13)', () => {
    const count = (r: Rig, t: string): number => (rows(r, `SELECT COUNT(*) AS c FROM ${t}`)[0]!['c'] as number);

    it('is registered with schemas and the old name is gone', () => {
      expect(discoverCommands().get('scene.generateVideos')?.stream).toBe('project');
      expect(commandSchemas['scene.generateVideos' as keyof typeof commandSchemas]).toBeDefined();
      expect(discoverCommands().has(['scene', 'createVideos'].join('.'))).toBe(false);
    });

    it('refuses an unapproved scene and creates no Shots node', async () => {
      const r = await boot();
      const { ids } = seed(r, 1);
      const res = await r.call('scene.generateVideos', { sceneId: ids[0] });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error.message).toContain('not_approved');
      expect(code(res)).toBe('preflight_failed');
      expect(rows(r, "SELECT id FROM node WHERE type = 'shots'")).toHaveLength(0);
      expect(rows(r, 'SELECT shots_node_id FROM scene WHERE id = ?', ids[0])[0]).toEqual({ shots_node_id: null });
    });

    it('rejects an unknown scene as invalid_request', async () => {
      const r = await boot();
      expect(code(await r.call('scene.generateVideos', { sceneId: ulid() }))).toBe('invalid_request');
    });

    it('creates the Shots node preparing and linked, starts no job (no LLM runner here), and answers created: false on a repeat', async () => {
      const r = await boot();
      const { ids } = seed(r, 2);
      await r.ok('scene.approve', { sceneId: ids[1] });
      const before = { job: count(r, 'job'), attempt: count(r, 'attempt'), run: count(r, 'llm_run') };
      const a = await r.ok<{ shotsNodeId: string; created: boolean }>('scene.generateVideos', { sceneId: ids[1] });
      expect(a.created).toBe(true);
      expect(rows(r, "SELECT * FROM node WHERE type = 'shots'")).toEqual([
        expect.objectContaining({ id: a.shotsNodeId, canvas: 'root', ref_id: ids[1], idem_key: `shots:${ids[1]}`, state: 'preparing', approval: 'none' }),
      ]);
      expect(rows(r, 'SELECT shots_node_id FROM scene WHERE id = ?', ids[1])[0]).toEqual({ shots_node_id: a.shotsNodeId });
      const events = eventTypes(r).length;
      expect(await r.ok('scene.generateVideos', { sceneId: ids[1] })).toEqual({ shotsNodeId: a.shotsNodeId, created: false });
      expect(eventTypes(r)).toHaveLength(events);
      expect(rows(r, "SELECT id FROM node WHERE type = 'shots'")).toHaveLength(1);
      // A-10 (m6): the first and every repeat call ensure one Film and one Video editor node, never more.
      expect(rows(r, "SELECT idem_key, x FROM node WHERE type IN ('film','editor') ORDER BY type")).toEqual([
        { idem_key: 'editor:root', x: 3108 },
        { idem_key: 'film:root', x: 2568 },
      ]);
      expect({ job: count(r, 'job'), attempt: count(r, 'attempt'), run: count(r, 'llm_run') }).toEqual(before);
    });
  });

  describe('scene.approve (W19, C13, A-6)', () => {
    /** Two subjects: u1 has an unlocked look, then two locked looks (look order = id order); u2 has no locked look. */
    function seedSubjects(r: Rig, sceneId: string): void {
      const sql = r.open.db.sqlite;
      sql.exec(`
        INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('as1','image','sheet','a/1.png','ready','generated',1), ('as2','image','sheet','a/2.png','ready','generated',1);
        INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('ns1','sheet','root','sheet:u1','ready',1,1), ('ns2','sheet','root','sheet:u2','ready',1,1);
        INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u1','character','One','one','ns1'), ('u2','character','Two','two','ns2');
        INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES
          ('look-1','u1','plain','plain',NULL), ('look-3','u1','third','third','as2'), ('look-2','u1','second','second','as1'), ('look-4','u2','only','only',NULL);`);
      sql.prepare('INSERT INTO scene_subject (scene_id,subject_id) VALUES (?,?), (?,?)').run(sceneId, 'u1', sceneId, 'u2');
    }
    const count = (r: Rig, t: string): number => (rows(r, `SELECT COUNT(*) AS c FROM ${t}`)[0]!['c'] as number);

    it('sets approved_at once, freezes the look used, and starts nothing', async () => {
      const r = await boot();
      const { ids } = seed(r, 2);
      seedSubjects(r, ids[0]!);
      const before = { job: count(r, 'job'), attempt: count(r, 'attempt'), take: count(r, 'take'), run: count(r, 'llm_run') };
      expect(await r.ok('scene.approve', { sceneId: ids[0] })).toEqual({ id: ids[0], outcome: 'approved' });
      expect(rows(r, 'SELECT id, approved_at FROM scene ORDER BY order_key')).toEqual([
        { id: ids[0], approved_at: 5000 },
        { id: ids[1], approved_at: null },
      ]);
      expect(rows(r, 'SELECT subject_id, look_id FROM scene_subject ORDER BY subject_id')).toEqual([
        { subject_id: 'u1', look_id: 'look-2' },
        { subject_id: 'u2', look_id: null },
      ]);
      expect(rows(r, "SELECT payload_json FROM event WHERE type = 'scene.upserted' AND entity_id = ?", ids[0]).map((e) => JSON.parse(e['payload_json'] as string))).toEqual([{ approved_at: 5000 }]);
      expect({ job: count(r, 'job'), attempt: count(r, 'attempt'), take: count(r, 'take'), run: count(r, 'llm_run') }).toEqual(before);
      // a second call changes nothing and announces nothing
      expect(await r.ok('scene.approve', { sceneId: ids[0] })).toEqual({ id: ids[0], outcome: 'already_approved' });
      expect(rows(r, "SELECT 1 FROM event WHERE type = 'scene.upserted' AND entity_id = ?", ids[0])).toHaveLength(1);
      expect((await r.query<{ status: string; approved: boolean }>('scene.detail', { sceneId: ids[0] })).status).toBe('approved');
    });

    it('freezes no look for a subject with only an unlocked ready sheet (A-6, A-35)', async () => {
      const r = await boot();
      const { ids } = seed(r, 1);
      seedSubjects(r, ids[0]!);
      r.open.db.sqlite.exec(`
        INSERT INTO card (id,node_id,kind,look_id) VALUES ('cu','ns2','sheet','look-4');
        INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES ('tu','cu',1,'standard','{}','ready','as1',1);`);
      await r.ok('scene.approve', { sceneId: ids[0] });
      expect(rows(r, "SELECT look_id FROM scene_subject WHERE subject_id = 'u2'")).toEqual([{ look_id: null }]);
    });

    /** A location subject with one locked look, linked as the scene's location only (no scene_subject row). */
    function seedLocation(r: Rig, sceneId: string): { subjectId: string; lookId: string } {
      const sql = r.open.db.sqlite;
      const subjectId = ulid();
      const lookId = ulid();
      sql.exec(`
        INSERT OR IGNORE INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('asL','image','sheet','a/l.png','ready','generated',1);
        INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('nsL','sheet','root','sheet:loc','ready',1,1);
        INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('${subjectId}','location','Kitchen','kitchen','nsL');
        INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES ('${lookId}','${subjectId}','day','day','asL');`);
      sql.prepare('UPDATE scene SET location_subject_id = ? WHERE id = ?').run(subjectId, sceneId);
      return { subjectId, lookId };
    }

    it('freezes the location look too, so an unlock is refused while the approved scene uses it (W19)', async () => {
      const r = await boot();
      const { ids } = seed(r, 1);
      const loc = seedLocation(r, ids[0]!);
      await r.ok('scene.approve', { sceneId: ids[0] });
      expect(rows(r, 'SELECT subject_id, look_id FROM scene_subject')).toEqual([{ subject_id: loc.subjectId, look_id: loc.lookId }]);
      expect(code(await r.call('look.lock', { action: 'unlock', lookId: loc.lookId }))).toBe('locked');
    });

    it('refuses to delete a subject used by an approved scene, as location; an unapproved scene does not block it', async () => {
      const r = await boot();
      const { ids } = seed(r, 2);
      const loc = seedLocation(r, ids[0]!);
      await r.ok('scene.approve', { sceneId: ids[0] });
      const res = await r.call('subject.delete', { subjectId: loc.subjectId });
      expect(code(res)).toBe('locked');
      expect(res.ok ? '' : res.error.message).toBe('Used by 1 approved scene');
      expect(rows(r, 'SELECT deleted_at FROM subject WHERE id = ?', loc.subjectId)[0]!['deleted_at']).toBeNull();
      r.open.db.sqlite.prepare('UPDATE scene SET approved_at = NULL WHERE id = ?').run(ids[0]);
      expect(code(await r.call('subject.delete', { subjectId: loc.subjectId }))).toBe('ok');
    });

    it('answers invalid_request for an unknown scene', async () => {
      const r = await boot();
      expect(code(await r.call('scene.approve', { sceneId: ulid() }))).toBe('invalid_request');
    });

    it('refuses update, delete, reorder of the approved scene, and leaves the others editable', async () => {
      const r = await boot();
      const { ids } = seed(r, 3);
      await r.ok('scene.approve', { sceneId: ids[1] });
      for (const patch of [{ slugline: 'INT. X' }, { summary: 'x' }, { estDurationSec: 9 }]) {
        expect(code(await r.call('scene.update', { id: ids[1], ...patch }))).toBe('locked');
      }
      expect(code(await r.call('scene.delete', { id: ids[1] }))).toBe('locked');
      expect(code(await r.call('scene.reorder', { id: ids[1], after: null }))).toBe('locked');
      expect(rows(r, 'SELECT slugline, summary, est_duration_sec FROM scene WHERE id = ?', ids[1])[0]).toEqual({ slugline: 'INT. ROOM 2', summary: 'Summary 2', est_duration_sec: 30 });
      expect(order(r)).toEqual(ids);
      await r.ok('scene.update', { id: ids[0], slugline: 'INT. OK' });
      await r.ok('scene.reorder', { id: ids[2], after: null });
      expect(order(r)).toEqual([ids[2], ids[0], ids[1]]);
    });

    it('a scene backfilled approved by migration 0002 refuses the same edits, slugline and summary included', async () => {
      const r = await boot();
      const v2 = mkdtempSync(join(tmpdir(), 'kine-v2-'));
      let approvedAt: number | null;
      try {
        buildV2Db(v2, { script: 'locked' });
        const p = openProjectDb(v2, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
        try {
          approvedAt = (p.sqlite.prepare("SELECT approved_at AS a FROM scene WHERE id = 'A'").get() as { a: number | null }).a;
        } finally {
          p.close();
        }
      } finally {
        rmSync(v2, { recursive: true, force: true });
      }
      expect(approvedAt).not.toBeNull();
      const { ids } = seed(r, 1);
      r.open.db.sqlite.prepare('UPDATE scene SET approved_at = ? WHERE id = ?').run(approvedAt, ids[0]);
      expect(code(await r.call('scene.update', { id: ids[0], slugline: 'INT. NEW' }))).toBe('locked');
      expect(code(await r.call('scene.update', { id: ids[0], summary: 'new' }))).toBe('locked');
      expect(code(await r.call('scene.delete', { id: ids[0] }))).toBe('locked');
      expect(code(await r.call('scene.reorder', { id: ids[0], after: null }))).toBe('locked');
    });
  });

  describe('scene.reopen (V2-T04, ST-04)', () => {
    async function approved() {
      const r = await boot();
      const { ids } = seed(r, 1);
      const sql = r.open.db.sqlite;
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h1', ids[0], 'a', 'h1', '{}');
      sql.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','sheet','x.png','ready','generated',1)").run();
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'shot', subjectId: 'h1', stage: 'shot', status: 'confirmed', now: 1 }); // the raw shot row above has no command to write it
      await r.ok('scene.approve', { sceneId: ids[0] });
      return { r, id: ids[0]! };
    }
    const stat = (r: Rig, sub: string) => rows(r, 'SELECT status, reopen_count AS c, reopened_at AS at FROM stage_record WHERE subject_id = ?', sub)[0]!;

    it('is registered with meta', async () => {
      const mod = await import('./reopen');
      expect(discoverCommands().get('scene.reopen')?.stream).toBe('project');
      expect(mod.meta.reversible).toBe(true);
    });

    it('reopens: keeps files and shots, marks downstream needs_review, then re-approve works', async () => {
      const { r, id } = await approved();
      expect(code(await r.call('scene.update', { id, slugline: 'X' }))).toBe('locked');
      const out = await r.ok<{ invalidatedCount: number }>('scene.reopen', { sceneId: id, reason: 'recut' });
      expect(out.invalidatedCount).toBe(1);
      expect(rows(r, 'SELECT approved_at FROM scene')[0]!['approved_at']).toBeNull();
      expect(rows(r, 'SELECT id FROM asset')).toHaveLength(1);
      expect(rows(r, 'SELECT id FROM shot')).toHaveLength(1);
      expect(stat(r, 'h1')['status']).toBe('needs_review');
      expect(stat(r, id)).toMatchObject({ status: 'draft', c: 1 });
      expect(stat(r, id)['at']).not.toBeNull();
      expect(eventTypes(r)).toContain('scene.reopened');
      await r.ok('scene.update', { id, slugline: 'X' });
      expect((await r.ok<{ outcome: string }>('scene.approve', { sceneId: id })).outcome).toBe('approved');
    });

    it('refuses a scene that is not approved', async () => {
      const r = await boot();
      const { ids } = seed(r, 1);
      const res = await r.call('scene.reopen', { sceneId: ids[0] });
      expect(res.ok ? 'ok' : res.error.message).toMatch(/^not_approved/);
    });
  });

  describe('scene.setSoundPlan (V12-T01, SD-02)', () => {
    const base = { ambience: 'Rain', foley: ['Steps'], music: { state: 'hold', note: '' }, entries: [] as unknown[], silences: [] as unknown[], transitions: [] as unknown[], isTurn: false };
    async function rig() {
      const r = await boot();
      const { ids } = seed(r, 2);
      const sql = r.open.db.sqlite;
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h1', ids[0], 'a', 'h1', '{}');
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h2', ids[1], 'a', 'h2', '{}');
      return { r, id: ids[0]! };
    }

    it('is registered with meta', async () => {
      const mod = await import('./set-sound-plan');
      expect(discoverCommands().get('scene.setSoundPlan')?.stream).toBe('project');
      expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
    });

    it('round-trips through scene.detail, accepts a cutOrd beyond the cuts, emits scene.upserted only', async () => {
      const { r, id } = await rig();
      const plan = { ...base, entries: [{ shotId: 'h1', cutOrd: 9, sound: 'Door' }], silences: [{ shotId: 'h1', cutOrd: 1, durationSec: 1, reason: '' }], transitions: [{ kind: 'j_cut', fromShotId: 'h1', toShotId: 'h1', leadSec: 1 }] };
      expect(await r.ok('scene.setSoundPlan', { sceneId: id, plan })).toEqual({ sceneId: id });
      expect((await r.query<{ soundPlan: unknown }>('scene.detail', { sceneId: id })).soundPlan).toEqual(plan);
      expect(eventTypes(r)).toContain('scene.upserted');
      expect(rows(r, 'SELECT count(*) AS n FROM stage_record')).toEqual([{ n: 0 }]);
    });

    it('refuses a shot of another scene (any list) and writes nothing', async () => {
      const { r, id } = await rig();
      for (const patch of [{ entries: [{ shotId: 'h2', cutOrd: 1, sound: 'x' }] }, { silences: [{ shotId: 'h2', cutOrd: 1, durationSec: 1, reason: '' }] }, { transitions: [{ kind: 'l_cut', fromShotId: 'h1', toShotId: 'h2', leadSec: 1 }] }]) {
        const res = await r.call('scene.setSoundPlan', { sceneId: id, plan: { ...base, ...patch } });
        expect(code(res)).toBe('invalid_request');
        expect(JSON.stringify(res)).toContain('unknown_shot:');
      }
      expect(rows(r, 'SELECT sound_json AS j FROM scene WHERE id = ?', id)).toEqual([{ j: null }]);
    });

    it('refuses an unknown scene', async () => {
      const { r } = await rig();
      expect(code(await r.call('scene.setSoundPlan', { sceneId: ulid(), plan: base }))).toBe('invalid_request');
    });
  });

  describe('scene.setBible (V6-T01, SB-01)', () => {
    const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [{ subjectId: 'u1', name: 'Ana' }], carriesOver: ['Coffee'] };
    const counts = (r: Rig) => ['job', 'attempt', 'llm_run'].map((t) => rows(r, `SELECT count(*) AS n FROM ${t}`)[0]!['n']);
    async function rig() {
      const r = await boot();
      const { ids } = seed(r, 1);
      r.open.db.sqlite.prepare("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u1','character','Ana','ana','n1')").run();
      r.open.db.sqlite.prepare('INSERT INTO scene_subject (scene_id,subject_id) VALUES (?,?)').run(ids[0], 'u1');
      return { r, id: ids[0]! };
    }

    it('is registered with meta', async () => {
      const mod = await import('./set-bible');
      expect(discoverCommands().get('scene.setBible')?.stream).toBe('project');
      expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
    });

    it('stores, returns, moves scene:bible to draft, works on an approved scene', async () => {
      const { r, id } = await rig();
      expect(await r.ok('scene.setBible', { sceneId: id, bible })).toEqual({ sceneId: id });
      expect(JSON.parse(rows(r, 'SELECT bible_json AS b FROM scene')[0]!['b'] as string)).toEqual(bible);
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'bible'", id)).toEqual([{ status: 'draft' }]);
      expect(eventTypes(r)).toContain('stage.updated');
      await r.ok('scene.approve', { sceneId: id });
      await r.ok('scene.setBible', { sceneId: id, bible: { ...bible, place: 'Hall' } });
      expect((await r.query<{ bible: { place: string } }>('scene.detail', { sceneId: id })).bible.place).toBe('Hall');
    });

    it('refuses a foreign subject and writes nothing', async () => {
      const { r, id } = await rig();
      const res = await r.call('scene.setBible', { sceneId: id, bible: { ...bible, present: [{ subjectId: 'zzz', name: 'X' }] } });
      expect(code(res)).toBe('invalid_request');
      expect(rows(r, 'SELECT bible_json AS b FROM scene')[0]!['b']).toBeNull();
      expect(rows(r, "SELECT id FROM stage_record WHERE stage = 'bible'")).toEqual([]);
    });

    it('a second set with a confirmed plan marks the plan and its shots needs_review, starts no work', async () => {
      const { r, id } = await rig();
      await r.ok('scene.setBible', { sceneId: id, bible });
      r.open.db.sqlite.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h1', id, 'a', 'h1', '{}');
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'scene', subjectId: id, stage: 'plan', status: 'confirmed', now: 1 });
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'shot', subjectId: 'h1', stage: 'shot', status: 'confirmed', now: 1 });
      const before = counts(r);
      await r.ok('scene.setBible', { sceneId: id, bible: { ...bible, time: 'Dawn' } });
      expect(rows(r, "SELECT subject_id AS s, status FROM stage_record WHERE status = 'needs_review' ORDER BY s")).toEqual([{ s: 'h1', status: 'needs_review' }, { s: id, status: 'needs_review' }].sort((a, b) => String(a.s).localeCompare(String(b.s))));
      expect(counts(r)).toEqual(before);
    });

    it('scene.delete leaves no bible or plan stage row', async () => {
      const r = await boot();
      seed(r, 1);
      const id = (await r.ok<{ id: string }>('scene.create', {})).id;
      await r.ok('scene.setBible', { sceneId: id, bible: { ...bible, present: [] } });
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'scene', subjectId: id, stage: 'plan', status: 'draft', now: 1 });
      await r.ok('scene.delete', { id });
      expect(rows(r, 'SELECT id FROM stage_record WHERE subject_id = ?', id)).toEqual([]);
    });
  });

  describe('scene.writeBible (V6-T11, SB-02)', () => {
    const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [{ subjectId: 'u1', name: 'Ana' }], carriesOver: ['Coffee'] };
    async function rig(script: NonNullable<Parameters<typeof createFakeBackend>[0]>['script']) {
      const backend = createFakeBackend({ script });
      const r = await boot('Gen', backend);
      const { ids } = seed(r, 3);
      const sql = r.open.db.sqlite;
      sql.prepare("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u1','character','Ana','ana','n1')").run();
      sql.prepare('INSERT INTO scene_subject (scene_id,subject_id) VALUES (?,?)').run(ids[1], 'u1');
      sql.prepare('UPDATE scene SET text = ? WHERE id = ?').run('T-ONE', ids[0]);
      sql.prepare('UPDATE scene SET text = ? WHERE id = ?').run('T-TWO', ids[1]);
      sql.prepare('UPDATE scene SET text = ? WHERE id = ?').run('T-THREE', ids[2]);
      sql.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify({ ...bible, place: 'Garage', present: [] }), ids[0]);
      return { r, backend, ids };
    }

    it('is registered with meta', async () => {
      const mod = await import('./write-bible');
      expect(discoverCommands().get('scene.writeBible')?.stream).toBe('project');
      expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
    });

    it('sends this scene and the previous bible only, stores a validated bible, writes one llm_run, stage draft', async () => {
      const { r, backend, ids } = await rig([{ kind: 'ok', output: { bible } } as never]);
      const res = await r.ok<{ sceneId: string; bible: unknown }>('scene.writeBible', { sceneId: ids[1] });
      expect(res).toEqual({ sceneId: ids[1], bible });
      const user = backend.calls[0]!.req!.user;
      expect(user).toContain('T-TWO');
      expect(user).toContain('Place: Garage');
      expect(user).not.toContain('T-ONE');
      expect(user).not.toContain('T-THREE');
      expect(JSON.parse(rows(r, 'SELECT bible_json AS b FROM scene WHERE id = ?', ids[1])[0]!['b'] as string)).toEqual(bible);
      expect(rows(r, "SELECT step, status FROM llm_run WHERE step = 'scene.bible'")).toEqual([{ step: 'scene.bible', status: 'succeeded' }]);
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'bible'", ids[1])).toEqual([{ status: 'draft' }]);
    });

    it('an unknown subject id is refused after the retry and stores nothing', async () => {
      const bad = { bible: { ...bible, present: [{ subjectId: 'zzz', name: 'X' }] } };
      const { r, ids } = await rig([{ kind: 'ok', output: bad } as never, { kind: 'ok', output: bad } as never]);
      expect(code(await r.call('scene.writeBible', { sceneId: ids[1] }))).not.toBe('ok');
      expect(rows(r, 'SELECT bible_json AS b FROM scene WHERE id = ?', ids[1])[0]!['b']).toBeNull();
    });

    it('a backend failure stores nothing', async () => {
      const { r, ids } = await rig([]);
      expect(code(await r.call('scene.writeBible', { sceneId: ids[1] }))).not.toBe('ok');
      expect(rows(r, 'SELECT bible_json AS b FROM scene WHERE id = ?', ids[1])[0]!['b']).toBeNull();
      expect(rows(r, "SELECT id FROM stage_record WHERE stage = 'bible'")).toEqual([]);
    });
  });
  describe('scene.setPlan / scene.writePlan (V6-T02, SB-04)', () => {
    const bible = { place: 'Kitchen', time: 'Night', weather: 'Rain', light: 'Lamp', present: [], carriesOver: [] };
    const plan = {
      intent: 'Ana waits alone.',
      coverage: [
        { purpose: 'Establish the room', framing: 'wide', camera: { kind: 'static' }, reason: 'Shows where she is.' },
        { purpose: 'Her face', framing: 'close', camera: { kind: 'move', move: 'dolly_in' }, reason: 'The wait gets heavy.' },
      ],
      signatureShot: { index: 1, reason: 'The push is the scene.' },
      moveVariety: 'One push, rest static.',
    };
    async function rig(script: NonNullable<Parameters<typeof createFakeBackend>[0]>['script'] = []) {
      const backend = createFakeBackend({ script });
      const r = await boot('Gen', backend);
      const { ids } = seed(r, 3);
      const sql = r.open.db.sqlite;
      ids.forEach((id, i) => sql.prepare('UPDATE scene SET text = ? WHERE id = ?').run(['T-ONE', 'T-TWO', 'T-THREE'][i], id));
      return { r, backend, ids };
    }
    const counts = (r: Rig) => rows(r, 'SELECT (SELECT COUNT(*) FROM job) AS j, (SELECT COUNT(*) FROM attempt) AS a')[0];

    it('is registered with meta', async () => {
      const set = await import('./set-plan');
      const write = await import('./write-plan');
      expect(discoverCommands().get('scene.setPlan')?.stream).toBe('project');
      expect(discoverCommands().get('scene.writePlan')?.stream).toBe('project');
      expect(set.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
      expect(write.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
    });

    it('setPlan stores the plan, moves scene:plan to awaiting_confirmation, emits events, runs nothing', async () => {
      const { r, ids } = await rig();
      expect(await r.ok('scene.setPlan', { sceneId: ids[1], plan })).toEqual({ sceneId: ids[1] });
      expect(JSON.parse(rows(r, 'SELECT plan_json AS p FROM scene WHERE id = ?', ids[1])[0]!['p'] as string)).toEqual(plan);
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", ids[1])).toEqual([{ status: 'awaiting_confirmation' }]);
      expect(eventTypes(r)).toEqual(expect.arrayContaining(['scene.upserted', 'stage.updated']));
      expect(rows(r, 'SELECT id FROM llm_run')).toEqual([]);
      expect(counts(r)).toEqual({ j: 0, a: 0 });
      const d = await r.query<{ plan: unknown; planStage: string }>('scene.detail', { sceneId: ids[1] });
      expect(d.plan).toEqual(plan);
      expect(d.planStage).toBe('awaiting_confirmation');
    });

    it('setPlan refuses an invalid plan and an unknown scene, storing nothing', async () => {
      const { r, ids } = await rig();
      expect(code(await r.call('scene.setPlan', { sceneId: ids[0], plan: { ...plan, coverage: [] } }))).not.toBe('ok');
      expect(code(await r.call('scene.setPlan', { sceneId: ulid(), plan }))).toBe('invalid_request');
      expect(rows(r, 'SELECT id FROM scene WHERE plan_json IS NOT NULL')).toEqual([]);
      expect(rows(r, "SELECT id FROM stage_record WHERE stage = 'plan'")).toEqual([]);
    });

    it('setPlan on a confirmed plan marks the scene\'s shots with results needs_review; a draft plan leaves them', async () => {
      const { r, ids } = await rig();
      const sql = r.open.db.sqlite;
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h1', ids[0], 'a', 'h1', '{}');
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h2', ids[1], 'a', 'h2', '{}');
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'scene', subjectId: ids[0], stage: 'plan', status: 'draft', now: 1 });
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'scene', subjectId: ids[1], stage: 'plan', status: 'confirmed', now: 1 });
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'shot', subjectId: 'h1', stage: 'shot', status: 'confirmed', now: 1 });
      upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'shot', subjectId: 'h2', stage: 'shot', status: 'confirmed', now: 1 });
      await r.ok('scene.setPlan', { sceneId: ids[0], plan });
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = 'h1'")).toEqual([{ status: 'confirmed' }]);
      await r.ok('scene.setPlan', { sceneId: ids[1], plan });
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = 'h2'")).toEqual([{ status: 'needs_review' }]);
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", ids[1])).toEqual([{ status: 'awaiting_confirmation' }]);
      expect(counts(r)).toEqual({ j: 0, a: 0 });
    });

    describe('plan gate (V6-T04, SB-05)', () => {
      const stageOf = (r: Rig, id: string) => rows(r, "SELECT status, reopen_count AS c, reopened_at AS at FROM stage_record WHERE subject_id = ? AND stage = 'plan'", id)[0];
      const noWork = (r: Rig) => ({ ...counts(r), run: rows(r, 'SELECT COUNT(*) AS n FROM llm_run')[0]!['n'] });
      async function planned() {
        const { r, ids } = await rig();
        await r.ok('scene.approve', { sceneId: ids[0] });
        await r.ok('scene.setPlan', { sceneId: ids[0], plan });
        return { r, id: ids[0]! };
      }

      it('is registered with meta', async () => {
        const c = await import('./confirm-plan');
        const o = await import('./reopen-plan');
        expect(discoverCommands().get('scene.confirmPlan')?.stream).toBe('project');
        expect(discoverCommands().get('scene.reopenPlan')?.stream).toBe('project');
        expect(c.meta).toEqual({ riskClass: 'lock', requiresApproval: true, reversible: true, spend: 'none' });
        expect(o.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
      });

      it('an unconfirmed plan blocks generateVideos before any node; project.next says why; confirm lets it proceed', async () => {
        const { r, id } = await planned();
        expect(stageOf(r, id)).toMatchObject({ status: 'awaiting_confirmation' });
        const res = await r.call('scene.generateVideos', { sceneId: id });
        expect(code(res)).toBe('invalid_request');
        expect(!res.ok && res.error.message).toMatch(/^plan_unconfirmed:/);
        expect(rows(r, "SELECT id FROM node WHERE type IN ('shots','film','editor')")).toEqual([]);
        expect(noWork(r)).toEqual({ j: 0, a: 0, run: 0 });
        const next = await r.query<{ next: { command: string; scope: { id: string }; blockedBy?: { stage: string; reason: string } }[] }>('project.next', {});
        expect(next.next.find((n) => n.command === 'shots.generateDrafts' && n.scope.id === id)?.blockedBy).toEqual({ stage: 'plan', reason: "Confirm this scene's plan first." });
        expect(await r.ok('scene.confirmPlan', { sceneId: id })).toEqual({ sceneId: id });
        expect(stageOf(r, id)).toMatchObject({ status: 'confirmed' });
        expect((await r.ok<{ created: boolean }>('scene.generateVideos', { sceneId: id })).created).toBe(true);
        const after = await r.query<typeof next>('project.next', {});
        expect(after.next.find((n) => n.command === 'shots.generateDrafts' && n.scope.id === id)?.blockedBy).toBeUndefined();
      });

      it('a scene with no plan generates as before', async () => {
        const { r, ids } = await rig();
        await r.ok('scene.approve', { sceneId: ids[2] });
        expect((await r.ok<{ created: boolean }>('scene.generateVideos', { sceneId: ids[2] })).created).toBe(true);
      });

      it('confirmPlan refuses no plan (no_plan:) and writes nothing when already confirmed', async () => {
        const { r, ids } = await rig();
        const res = await r.call('scene.confirmPlan', { sceneId: ids[0] });
        expect(code(res)).toBe('invalid_request');
        expect(!res.ok && res.error.message).toMatch(/^no_plan:/);
        expect(code(await r.call('scene.confirmPlan', { sceneId: ulid() }))).toBe('invalid_request');
        await r.ok('scene.setPlan', { sceneId: ids[0], plan });
        await r.ok('scene.confirmPlan', { sceneId: ids[0] });
        const events = eventTypes(r).length;
        await r.ok('scene.confirmPlan', { sceneId: ids[0] });
        expect(eventTypes(r)).toHaveLength(events);
      });

      it('reopenPlan: back to awaiting_confirmation, shots with results needs_review, takes kept, nothing started; blocks again', async () => {
        const { r, id } = await planned();
        const sql = r.open.db.sqlite;
        sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('h1', id, 'a', 'h1', '{}');
        upsertStage(r.open.db.orm, { projectId: r.projectId, subjectType: 'shot', subjectId: 'h1', stage: 'shot', status: 'confirmed', now: 1 });
        await r.ok('scene.confirmPlan', { sceneId: id });
        const before = noWork(r);
        const takes = rows(r, 'SELECT COUNT(*) AS n FROM take')[0];
        expect(await r.ok('scene.reopenPlan', { sceneId: id, reason: 'recut' })).toEqual({ sceneId: id, invalidatedCount: 1 });
        expect(stageOf(r, id)).toMatchObject({ status: 'awaiting_confirmation', c: 1 });
        expect(stageOf(r, id)!['at']).not.toBeNull();
        expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = 'h1'")).toEqual([{ status: 'needs_review' }]);
        expect(rows(r, 'SELECT COUNT(*) AS n FROM take')[0]).toEqual(takes);
        expect(noWork(r)).toEqual(before);
        expect(code(await r.call('scene.generateVideos', { sceneId: id }))).toBe('invalid_request');
      });

      it('reopenPlan refuses a plan that is not confirmed', async () => {
        const { r, id } = await planned();
        const res = await r.call('scene.reopenPlan', { sceneId: id });
        expect(!res.ok && res.error.message).toMatch(/^not_confirmed:/);
      });
    });

    it('writePlan without a bible is refused no_bible: and runs nothing', async () => {
      const { r, backend, ids } = await rig([{ kind: 'ok', output: { plan } } as never]);
      const res = await r.call('scene.writePlan', { sceneId: ids[1] });
      expect(code(res)).toBe('invalid_request');
      expect(!res.ok && res.error.message).toMatch(/^no_bible:/);
      expect(backend.calls).toHaveLength(0);
      expect(rows(r, 'SELECT id FROM llm_run')).toEqual([]);
      expect(rows(r, 'SELECT id FROM scene WHERE plan_json IS NOT NULL')).toEqual([]);
    });

    it('writePlan sends this scene and its bible only, stores a validated plan, one llm_run, awaiting_confirmation', async () => {
      const { r, backend, ids } = await rig([{ kind: 'ok', output: { plan } } as never]);
      r.open.db.sqlite.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify(bible), ids[1]);
      const res = await r.ok<{ sceneId: string; plan: unknown }>('scene.writePlan', { sceneId: ids[1] });
      expect(res).toEqual({ sceneId: ids[1], plan });
      const user = backend.calls[0]!.req!.user;
      expect(user).toContain('T-TWO');
      expect(user).toContain('Place: Kitchen');
      expect(user).not.toContain('T-ONE');
      expect(user).not.toContain('T-THREE');
      expect(JSON.parse(rows(r, 'SELECT plan_json AS p FROM scene WHERE id = ?', ids[1])[0]!['p'] as string)).toEqual(plan);
      expect(rows(r, "SELECT step, status FROM llm_run WHERE step = 'scene.plan'")).toEqual([{ step: 'scene.plan', status: 'succeeded' }]);
      expect(rows(r, "SELECT status FROM stage_record WHERE subject_id = ? AND stage = 'plan'", ids[1])).toEqual([{ status: 'awaiting_confirmation' }]);
      expect(counts(r)).toEqual({ j: 0, a: 0 });
    });

    it('the context carries the profile shotRules when an override sets some', async () => {
      const { r, backend, ids } = await rig([{ kind: 'ok', output: { plan } } as never]);
      const sql = r.open.db.sqlite;
      sql.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify(bible), ids[1]);
      sql.prepare('UPDATE project SET preferences_json = ?').run(JSON.stringify({ fields: {}, custom: [], profileOverrides: { shotRules: ['RULE-ALPHA'] } }));
      await r.ok('scene.writePlan', { sceneId: ids[1] });
      expect(backend.calls[0]!.req!.user).toContain('RULE-ALPHA');
    });

    it('a backend failure stores nothing', async () => {
      const { r, ids } = await rig([]);
      r.open.db.sqlite.prepare('UPDATE scene SET bible_json = ? WHERE id = ?').run(JSON.stringify(bible), ids[1]);
      expect(code(await r.call('scene.writePlan', { sceneId: ids[1] }))).not.toBe('ok');
      expect(rows(r, 'SELECT id FROM scene WHERE plan_json IS NOT NULL')).toEqual([]);
      expect(rows(r, "SELECT id FROM stage_record WHERE stage = 'plan'")).toEqual([]);
    });
  });
  describe('scene.writeSoundPlan (V12-T09)', () => {
    const mk = (shotId: string) => ({
      ambience: 'Rain', foley: [], music: { state: 'hold', note: '' }, isTurn: false, silences: [], transitions: [],
      entries: [{ shotId, cutOrd: 1, sound: 'Door' }],
    });
    async function rig(script: NonNullable<Parameters<typeof createFakeBackend>[0]>['script']) {
      const backend = createFakeBackend({ script });
      const r = await boot('Gen', backend);
      const { ids } = seed(r, 3);
      const sql = r.open.db.sqlite;
      ids.forEach((id, i) => sql.prepare('UPDATE scene SET text = ? WHERE id = ?').run(['T-ONE', 'T-TWO', 'T-THREE'][i], id));
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('sh2', ids[1], 'a', 'sh2', JSON.stringify({ subjectAction: 'ACT-TWO' }));
      sql.prepare('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,4,?)').run('sh3', ids[2], 'a', 'sh3', JSON.stringify({ subjectAction: 'ACT-THREE' }));
      sql.prepare('UPDATE scene SET sound_json = ? WHERE id = ?').run(JSON.stringify({ ...mk('x'), entries: [], music: { state: 'swell', note: '' } }), ids[0]);
      return { r, backend, ids };
    }

    it('is registered with meta', async () => {
      const mod = await import('./write-sound-plan');
      expect(discoverCommands().get('scene.writeSoundPlan')?.stream).toBe('project');
      expect(mod.meta).toEqual({ riskClass: 'safe', requiresApproval: false, reversible: true, spend: 'none' });
    });

    it('sends this scene and the previous music state only, stores the plan, writes one llm_run', async () => {
      const { r, backend, ids } = await rig([{ kind: 'ok', output: { plan: mk('sh2') } } as never]);
      const res = await r.ok<{ sceneId: string; plan: unknown }>('scene.writeSoundPlan', { sceneId: ids[1] });
      expect(res).toEqual({ sceneId: ids[1], plan: mk('sh2') });
      const user = backend.calls[0]!.req!.user;
      expect(user).toContain('ACT-TWO');
      expect(user).toContain('swell');
      expect(user).not.toContain('ACT-THREE');
      expect(user).not.toContain('T-ONE');
      expect(JSON.parse(rows(r, 'SELECT sound_json AS j FROM scene WHERE id = ?', ids[1])[0]!['j'] as string)).toEqual(mk('sh2'));
      expect(rows(r, "SELECT step, status FROM llm_run WHERE step = 'sound.plan'")).toEqual([{ step: 'sound.plan', status: 'succeeded' }]);
    });

    it('an unknown shot is refused after the retry and stores nothing', async () => {
      const bad = { plan: mk('nope') };
      const { r, ids } = await rig([{ kind: 'ok', output: bad } as never, { kind: 'ok', output: bad } as never]);
      expect(code(await r.call('scene.writeSoundPlan', { sceneId: ids[1] }))).not.toBe('ok');
      expect(rows(r, 'SELECT sound_json AS j FROM scene WHERE id = ?', ids[1])[0]!['j']).toBeNull();
    });

    it('a backend failure stores nothing', async () => {
      const { r, ids } = await rig([]);
      expect(code(await r.call('scene.writeSoundPlan', { sceneId: ids[1] }))).not.toBe('ok');
      expect(rows(r, 'SELECT sound_json AS j FROM scene WHERE id = ?', ids[1])[0]!['j']).toBeNull();
    });

    it('a scene with no shots is refused no_shots: and starts no run', async () => {
      const { r, backend, ids } = await rig([{ kind: 'ok', output: { plan: mk('sh2') } } as never]);
      r.open.db.sqlite.prepare('DELETE FROM shot WHERE scene_id = ?').run(ids[1]);
      const res = await r.call('scene.writeSoundPlan', { sceneId: ids[1] });
      expect(code(res)).toBe('invalid_request');
      expect(!res.ok && res.error.message).toMatch(/^no_shots:/);
      expect(backend.calls).toHaveLength(0);
      expect(rows(r, "SELECT id FROM llm_run WHERE step = 'sound.plan'")).toEqual([]);
    });
  });

  describe('sequence membership (V5-T01, SQ-01)', () => {
    const seqEvents = (r: Rig) => rows(r, "SELECT entity_id AS id, payload_json AS p FROM event WHERE type = 'sequence.upserted' ORDER BY seq").map((x) => ({ id: x['id'], ...(JSON.parse(x['p'] as string) as object) }));
    const seqOf = (r: Rig, id: string) => rows(r, 'SELECT sequence_id AS q FROM scene WHERE id = ?', id)[0]!['q'];

    it('approving the last unapproved scene flips the sequence to approved with one event; reopen returns it to draft', async () => {
      const r = await boot();
      const { ids } = seed(r, 2);
      await r.ok('scene.approve', { sceneId: ids[0] });
      expect(seqEvents(r)).toEqual([]);
      await r.ok('scene.approve', { sceneId: ids[1] });
      expect(seqEvents(r)).toEqual([{ id: 'implicit_sequence', status: 'approved' }]);
      expect(rows(r, 'SELECT status FROM sequence')).toEqual([{ status: 'approved' }]);
      await r.ok('scene.reopen', { sceneId: ids[1] });
      expect(rows(r, 'SELECT status FROM sequence')).toEqual([{ status: 'draft' }]);
      expect(seqEvents(r).at(-1)).toEqual({ id: 'implicit_sequence', status: 'draft' });
    });

    it('create lands in the sequence of the scene before it; a new scene makes an approved sequence draft', async () => {
      const r = await boot();
      const { ids } = seed(r, 2);
      r.open.db.sqlite.prepare("INSERT INTO sequence (id, project_id, ord, title) VALUES ('B', 'p', 1, 'B')").run();
      r.open.db.sqlite.prepare("UPDATE scene SET sequence_id = 'B' WHERE id = ?").run(ids[1]);
      const mid = (await r.ok<{ id: string }>('scene.create', { after: ids[0] })).id;
      const end = (await r.ok<{ id: string }>('scene.create', {})).id;
      expect([seqOf(r, mid), seqOf(r, end)]).toEqual(['implicit_sequence', 'B']);
      const front = (await r.ok<{ id: string }>('scene.create', { after: null })).id;
      expect(seqOf(r, front)).toBe('implicit_sequence');
    });

    it('create into an approved sequence reopens it to draft', async () => {
      const r = await boot();
      const { ids } = seed(r, 1);
      await r.ok('scene.approve', { sceneId: ids[0] });
      await r.ok('scene.create', { after: ids[0] });
      expect(rows(r, 'SELECT status FROM sequence')).toEqual([{ status: 'draft' }]);
    });

    it('reorder re-homes the moved scene and renumbers; delete of the only unapproved scene approves the rest', async () => {
      const r = await boot();
      const { ids } = seed(r, 3);
      const sql = r.open.db.sqlite;
      sql.prepare("INSERT INTO sequence (id, project_id, ord, title) VALUES ('B', 'p', 1, 'B')").run();
      sql.prepare("UPDATE scene SET sequence_id = 'B' WHERE id = ?").run(ids[2]);
      await r.ok('scene.reorder', { id: ids[0], after: ids[2] });
      expect(seqOf(r, ids[0]!)).toBe('B');
      expect(rows(r, 'SELECT id, ord FROM sequence ORDER BY ord')).toEqual([{ id: 'implicit_sequence', ord: 0 }, { id: 'B', ord: 1 }]);
      await r.ok('scene.approve', { sceneId: ids[1] });
      await r.ok('scene.approve', { sceneId: ids[2] });
      await r.ok('scene.delete', { id: ids[0] });
      expect(rows(r, 'SELECT id, status FROM sequence ORDER BY ord')).toEqual([{ id: 'implicit_sequence', status: 'approved' }, { id: 'B', status: 'approved' }]);
    });
  });
});
