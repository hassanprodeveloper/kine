// subject.create|update|delete and look.create|update (Task 2.02): node-first sheet node, fixed folders, Q-2-13 soft delete.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { ulid } from 'ulid';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandSchemas, LOCAL_DESKTOP_CLIENT_ID, SubjectRowSchema, type Envelope } from '@kine/schema';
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
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-subject-'))));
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
  const probe = defineModule({ id: 'probe', dependsOn: ['project'], init: (c) => void (projects = c.get('projects')) });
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
const message = (r: Result) => (r.ok ? '' : r.error.message);
const eventTypes = (r: Rig): string[] => rows(r, 'SELECT type FROM event ORDER BY seq').map((x) => x['type'] as string);
const root = (r: Rig) => r.open.root;

interface Created { subjectId: string; nodeId: string; lookId: string; cardId: string }
const createSubject = (r: Rig, kind: 'character' | 'prop' | 'location', name: string, fields?: Record<string, string | null>) =>
  r.ok<Created>('subject.create', { kind, name, ...(fields ? { fields } : {}) });

/** A shot (and the scene it needs) using the look: what blocks deletion and locked edits. */
function useLook(r: Rig, c: Created): void {
  const sql = r.open.db.sqlite;
  sql.exec("INSERT OR IGNORE INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
  const shotId = ulid();
  sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?, 'sc', 'a0', 'SH01', 5, '{}')").run(shotId);
  sql.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run(shotId, c.subjectId, c.lookId);
}

describe('subject and look commands', () => {
  it('are registered on the project stream with schemas', () => {
    for (const t of ['subject.create', 'subject.update', 'subject.delete', 'look.create', 'look.update']) {
      expect(discoverCommands().get(t)?.stream).toBe('project');
      expect(commandSchemas[t]).toBeDefined();
    }
  });

  it('subject.create: sheet node first, then subject, default look and sheet card; folder exists after commit', async () => {
    const r = await boot();
    const before = eventTypes(r).length;
    const c = await createSubject(r, 'character', 'Ali Baba', { role: 'thief', ageRange: null });
    expect(eventTypes(r).slice(before)).toEqual(['node.upserted', 'subject.upserted', 'look.upserted', 'card.upserted']);
    const node = rows(r, 'SELECT * FROM node WHERE id = ?', c.nodeId)[0]!;
    expect(node).toMatchObject({ type: 'sheet', canvas: 'root', ref_id: c.subjectId, idem_key: `sheet:${c.subjectId}`, state: 'ready' });
    const subject = SubjectRowSchema.parse(rows(r, 'SELECT * FROM subject')[0]);
    expect(subject).toMatchObject({ id: c.subjectId, name: 'Ali Baba', slug: 'ali-baba', kind: 'character', node_id: c.nodeId });
    expect(subject.fields_json['role']).toEqual({ value: 'thief', source: 'user', missing: false });
    expect(subject.fields_json['ageRange']).toEqual({ value: null, source: 'user', missing: true });
    expect(rows(r, 'SELECT * FROM look')[0]).toMatchObject({ id: c.lookId, subject_id: c.subjectId, name: 'default', slug: 'default' });
    expect(rows(r, 'SELECT * FROM card')[0]).toMatchObject({ id: c.cardId, node_id: c.nodeId, kind: 'sheet', look_id: c.lookId });
    expect(existsSync(join(root(r), 'sheets/characters/ali-baba/default'))).toBe(true);
  });

  it('subject.create: props and locations get their own folders; blank names and unknown kinds are rejected', async () => {
    const r = await boot();
    await createSubject(r, 'prop', 'Lamp');
    await createSubject(r, 'location', 'Old Bar');
    expect(existsSync(join(root(r), 'sheets/props/lamp/default'))).toBe(true);
    expect(existsSync(join(root(r), 'sheets/locations/old-bar/default'))).toBe(true);
    expect(code(await r.call('subject.create', { kind: 'prop', name: '  ' }))).toBe('invalid_request');
    expect(code(await r.call('subject.create', { kind: 'vehicle', name: 'x' }))).toBe('invalid_request');
  });

  it('subject.create: a failed transaction leaves no folder and no rows', async () => {
    const r = await boot();
    // Break the second insert: the node commits with the subject or not at all.
    r.open.db.sqlite.exec("CREATE TRIGGER boom BEFORE INSERT ON card BEGIN SELECT RAISE(ABORT, 'boom'); END");
    const res = await r.call('subject.create', { kind: 'character', name: 'Ghost' });
    expect(res.ok).toBe(false);
    expect(rows(r, 'SELECT * FROM subject')).toEqual([]);
    expect(rows(r, "SELECT * FROM node WHERE type = 'sheet'")).toEqual([]);
    expect(existsSync(join(root(r), 'sheets/characters/ghost'))).toBe(false);
  });

  it('subject.update: edits set source user and missing false; clearing marks missing; slug and folder stay', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const before = eventTypes(r).length;
    await r.ok('subject.update', { subjectId: c.subjectId, name: 'Alicia', fields: { role: 'lead', look: 'red coat' } });
    expect(eventTypes(r).slice(before)).toEqual(['subject.upserted']);
    let s = SubjectRowSchema.parse(rows(r, 'SELECT * FROM subject')[0]);
    expect(s.name).toBe('Alicia');
    expect(s.slug).toBe('ali');
    expect(s.fields_json['role']).toEqual({ value: 'lead', source: 'user', missing: false });
    expect(s.fields_json['look']).toEqual({ value: 'red coat', source: 'user', missing: false });
    await r.ok('subject.update', { subjectId: c.subjectId, fields: { role: null } });
    s = SubjectRowSchema.parse(rows(r, 'SELECT * FROM subject')[0]);
    expect(s.fields_json['role']).toEqual({ value: null, source: 'user', missing: true });
    expect(s.fields_json['look']?.value).toBe('red coat');
    expect(existsSync(join(root(r), 'sheets/characters/ali/default'))).toBe(true);
  });

  it('subject.update / delete on an unknown subject: invalid_request naming the entity (Q-1-90)', async () => {
    const r = await boot();
    const id = ulid();
    for (const [type, payload] of [['subject.update', { subjectId: id, name: 'x' }], ['subject.delete', { subjectId: id }]] as const) {
      const res = await r.call(type, payload);
      expect(code(res), type).toBe('invalid_request');
      expect(message(res), type).toMatch(/subject/);
    }
  });

  it('subject.delete: soft deletes an unused subject and emits subject.removed; the folder stays', async () => {
    const r = await boot();
    const c = await createSubject(r, 'prop', 'Lamp');
    const before = eventTypes(r).length;
    await r.ok('subject.delete', { subjectId: c.subjectId });
    expect(eventTypes(r).slice(before)).toEqual(['subject.removed', 'node.removed']);
    expect(rows(r, "SELECT entity_id FROM event WHERE type = 'node.removed'")).toEqual([{ entity_id: c.nodeId }]);
    // no rows are deleted: the node row stays, but the snapshot leaves it out (Q-2-69)
    expect(rows(r, 'SELECT id FROM node WHERE id = ?', c.nodeId)).toHaveLength(1);
    const snap = await r.query<{ nodes: { id: string }[]; subjects: unknown[]; cards: unknown[] }>('project.snapshot', {});
    expect(snap.nodes.map((n) => n.id)).not.toContain(c.nodeId);
    expect(snap.subjects).toEqual([]);
    expect(snap.cards).toEqual([]);
    expect(rows(r, 'SELECT deleted_at FROM subject')[0]!['deleted_at']).toBe(5000);
    expect(existsSync(join(root(r), 'sheets/props/lamp/default'))).toBe(true);
    // gone for further edits, and for a repeated delete
    expect(code(await r.call('subject.delete', { subjectId: c.subjectId }))).toBe('invalid_request');
    expect(code(await r.call('subject.update', { subjectId: c.subjectId, name: 'x' }))).toBe('invalid_request');
    // the slug is not reused: the folder is still there
    const again = await createSubject(r, 'prop', 'Lamp');
    expect(rows(r, 'SELECT slug FROM subject WHERE id = ?', again.subjectId)[0]!['slug']).toBe('lamp-2');
  });

  it('subject.delete: blocked with `locked` ("Used by N shots") while a shot_look references the subject', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    useLook(r, c);
    const before = eventTypes(r).length;
    const res = await r.call('subject.delete', { subjectId: c.subjectId });
    expect(code(res)).toBe('locked');
    expect(message(res)).toMatch(/Used by 1 shot/);
    expect(rows(r, 'SELECT deleted_at FROM subject')[0]!['deleted_at']).toBeNull();
    expect(eventTypes(r).length).toBe(before);
  });

  it('look.create: unique slug within the subject (-2), a sheet card, a folder; unknown subject rejected', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const a = await r.ok<{ lookId: string; cardId: string }>('look.create', { subjectId: c.subjectId, name: 'Suit', description: 'navy suit' });
    const b = await r.ok<{ lookId: string; cardId: string }>('look.create', { subjectId: c.subjectId, name: 'suit' });
    expect(rows(r, 'SELECT slug, description FROM look WHERE id = ?', a.lookId)[0]).toEqual({ slug: 'suit', description: 'navy suit' });
    expect(rows(r, 'SELECT slug FROM look WHERE id = ?', b.lookId)[0]).toEqual({ slug: 'suit-2' });
    expect(rows(r, 'SELECT node_id, kind, look_id FROM card WHERE id = ?', b.cardId)[0]).toEqual({ node_id: c.nodeId, kind: 'sheet', look_id: b.lookId });
    expect(existsSync(join(root(r), 'sheets/characters/ali/suit'))).toBe(true);
    expect(existsSync(join(root(r), 'sheets/characters/ali/suit-2'))).toBe(true);
    const bad = await r.call('look.create', { subjectId: ulid(), name: 'x' });
    expect(code(bad)).toBe('invalid_request');
    expect(message(bad)).toMatch(/subject/);
  });

  it('look.update: name, description and panel crops; unknown look names the entity', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const crops = { front: { x: 0, y: 0, w: 0.3, h: 1 }, back: { x: 0.3, y: 0, w: 0.3, h: 1 }, headshot: { x: 0.6, y: 0, w: 0.4, h: 1 } };
    const before = eventTypes(r).length;
    expect(await r.ok('look.update', { lookId: c.lookId, name: 'Casual', description: 'jeans', panelCrops: crops })).toEqual({ lookId: c.lookId, derived: false });
    expect(eventTypes(r).slice(before)).toEqual(['look.upserted']);
    const row = rows(r, 'SELECT name, slug, description, panel_crops_json FROM look WHERE id = ?', c.lookId)[0]!;
    expect(row).toMatchObject({ name: 'Casual', slug: 'default', description: 'jeans' });
    expect(JSON.parse(row['panel_crops_json'] as string)).toEqual(crops);
    const bad = await r.call('look.update', { lookId: ulid(), name: 'x' });
    expect(code(bad)).toBe('invalid_request');
    expect(message(bad)).toMatch(/look/);
  });

  it('look.update: a description edit on a used, locked look derives a new look, a name edit does not; crops stay editable (Q-2-3, Q-2-29)', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const sql = r.open.db.sqlite;
    sql.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('as','image','sheet','sheets/characters/ali/default/sheet_v01.png','ready','generated',1)");
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'as', locked_at = 1 WHERE id = ?").run(c.lookId);
    // unused and locked: in place
    expect(await r.ok('look.update', { lookId: c.lookId, description: 'free edit' })).toEqual({ lookId: c.lookId, derived: false });
    useLook(r, c);
    const res = await r.ok<{ lookId: string; derived: boolean }>('look.update', { lookId: c.lookId, description: 'changed' });
    expect(res.derived).toBe(true);
    expect(res.lookId).not.toBe(c.lookId);
    expect(rows(r, 'SELECT description FROM look')[0]!['description']).toBe('free edit');
    const crops = { front: { x: 0, y: 0, w: 0.3, h: 1 }, back: { x: 0.3, y: 0, w: 0.3, h: 1 }, headshot: { x: 0.6, y: 0, w: 0.4, h: 1 } };
    expect(await r.ok('look.update', { lookId: c.lookId, panelCrops: crops })).toEqual({ lookId: c.lookId, derived: false });
    // a name-only edit of a used, locked look succeeds (04 §7, Q-2-26)
    expect(await r.ok('look.update', { lookId: c.lookId, name: 'Renamed' })).toEqual({ lookId: c.lookId, derived: false });
    expect(rows(r, 'SELECT name FROM look')[0]!['name']).toBe('Renamed');
    // the same value is not an edit
    expect(await r.ok('look.update', { lookId: c.lookId, description: 'free edit' })).toEqual({ lookId: c.lookId, derived: false });
  });
});
