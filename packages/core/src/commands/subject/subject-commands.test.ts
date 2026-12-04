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

  it('subject.create: the Elements node first, then subject, first look "Variant 1" and sheet card; folder exists after commit', async () => {
    const r = await boot();
    const before = eventTypes(r).length;
    const c = await createSubject(r, 'character', 'Ali Baba', { role: 'thief', ageRange: null });
    expect(eventTypes(r).slice(before)).toEqual(['node.upserted', 'subject.upserted', 'look.upserted', 'card.upserted']);
    await createSubject(r, 'prop', 'Lamp');
    expect(rows(r, "SELECT id FROM node WHERE type = 'elements'")).toHaveLength(1);
    const node = rows(r, 'SELECT * FROM node WHERE id = ?', c.nodeId)[0]!;
    expect(node).toMatchObject({ type: 'elements', canvas: 'root', ref_id: null, idem_key: 'elements:root', state: 'ready' });
    const subject = SubjectRowSchema.parse(rows(r, 'SELECT * FROM subject')[0]);
    expect(subject).toMatchObject({ id: c.subjectId, name: 'Ali Baba', slug: 'ali-baba', kind: 'character', node_id: c.nodeId });
    expect(subject.fields_json['role']).toEqual({ value: 'thief', source: 'user', missing: false });
    expect(subject.fields_json['ageRange']).toEqual({ value: null, source: 'user', missing: true });
    expect(rows(r, 'SELECT * FROM look')[0]).toMatchObject({ id: c.lookId, subject_id: c.subjectId, name: 'Variant 1', slug: 'variant-1' });
    expect(rows(r, 'SELECT * FROM card')[0]).toMatchObject({ id: c.cardId, node_id: c.nodeId, kind: 'sheet', look_id: c.lookId });
    expect(existsSync(join(root(r), 'sheets/characters/ali-baba/variant-1'))).toBe(true);
  });

  it('subject.create: props and locations get their own folders; blank names and unknown kinds are rejected', async () => {
    const r = await boot();
    await createSubject(r, 'prop', 'Lamp');
    await createSubject(r, 'location', 'Old Bar');
    expect(existsSync(join(root(r), 'sheets/props/lamp/variant-1'))).toBe(true);
    expect(existsSync(join(root(r), 'sheets/locations/old-bar/variant-1'))).toBe(true);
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
    expect(rows(r, "SELECT * FROM node WHERE type = 'elements'")).toEqual([]);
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
    expect(existsSync(join(root(r), 'sheets/characters/ali/variant-1'))).toBe(true);
  });

  it('design keys: stored as user fields; a key outside the kind is refused design_key: (V4-T01)', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    await r.ok('subject.update', { subjectId: c.subjectId, fields: { hair: 'red' } });
    expect(SubjectRowSchema.parse(rows(r, 'SELECT * FROM subject')[0]).fields_json['hair']).toEqual({ value: 'red', source: 'user', missing: false });
    const p = await createSubject(r, 'prop', 'Key');
    const bad = await r.call('subject.update', { subjectId: p.subjectId, fields: { hair: 'red' } });
    expect(code(bad)).toBe('invalid_request');
    expect(message(bad)).toMatch(/^design_key:/);
    const bad2 = await r.call('subject.create', { kind: 'prop', name: 'Lamp', fields: { hair: 'x' } });
    expect(message(bad2)).toMatch(/^design_key:/);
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
    expect(eventTypes(r).slice(before)).toEqual(['subject.removed']);
    // no rows are deleted and the shared Elements node stays (DL-70)
    expect(rows(r, 'SELECT id FROM node WHERE id = ?', c.nodeId)).toHaveLength(1);
    const snap = await r.query<{ nodes: { id: string }[]; subjects: unknown[]; cards: unknown[] }>('project.snapshot', {});
    expect(snap.nodes.map((n) => n.id)).toContain(c.nodeId);
    expect(snap.subjects).toEqual([]);
    expect(snap.cards).toEqual([]);
    expect(rows(r, 'SELECT deleted_at FROM subject')[0]!['deleted_at']).toBe(5000);
    expect(existsSync(join(root(r), 'sheets/props/lamp/variant-1'))).toBe(true);
    // gone for further edits, and for a repeated delete
    expect(code(await r.call('subject.delete', { subjectId: c.subjectId }))).toBe('invalid_request');
    expect(code(await r.call('subject.update', { subjectId: c.subjectId, name: 'x' }))).toBe('invalid_request');
    // the slug is not reused: the folder is still there
    const again = await createSubject(r, 'prop', 'Lamp');
    expect(rows(r, 'SELECT slug FROM subject WHERE id = ?', again.subjectId)[0]!['slug']).toBe('lamp-2');
  });

  it('subject.delete: marks only the scenes that listed the subject needs_review and spends nothing (V13-T07)', async () => {
    const r = await boot();
    const c = await createSubject(r, 'prop', 'Lamp');
    const a = await r.ok<{ id: string }>('scene.create', { slugline: 'INT. A - DAY' });
    const b = await r.ok<{ id: string }>('scene.create', { slugline: 'INT. B - DAY' });
    r.open.db.sqlite.prepare('INSERT INTO scene_subject (scene_id, subject_id) VALUES (?, ?)').run(a.id, c.subjectId);
    const spend = ['take', 'attempt', 'job', 'llm_run'].map((t) => rows(r, `SELECT COUNT(*) AS n FROM ${t}`)[0]!['n']);
    const seq = (rows(r, 'SELECT MAX(seq) AS m FROM event')[0]!['m'] as number) ?? 0;
    await r.ok('subject.delete', { subjectId: c.subjectId });
    const status = (id: string) => rows(r, "SELECT status, reason FROM stage_record WHERE subject_id = ? AND stage = 'scene'", id)[0];
    expect(status(a.id)).toEqual({ status: 'needs_review', reason: 'invalidated' });
    expect(status(b.id)).toMatchObject({ status: 'draft' });
    const ev = rows(r, 'SELECT type, entity_id FROM event WHERE seq > ? ORDER BY seq', seq).map((e) => e['type']);
    expect(ev.filter((t) => t === 'stage.updated')).toHaveLength(1);
    expect(['take', 'attempt', 'job', 'llm_run'].map((t) => rows(r, `SELECT COUNT(*) AS n FROM ${t}`)[0]!['n'])).toEqual(spend);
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
    expect(row).toMatchObject({ name: 'Casual', slug: 'variant-1', description: 'jeans' });
    expect(JSON.parse(row['panel_crops_json'] as string)).toEqual(crops);
    const bad = await r.call('look.update', { lookId: ulid(), name: 'x' });
    expect(code(bad)).toBe('invalid_request');
    expect(message(bad)).toMatch(/look/);
  });

  it('look.update: a description edit on a used, locked look is `locked`, a name edit is not; crops stay editable (Q-2-3, Q-2-29)', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const sql = r.open.db.sqlite;
    sql.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('as','image','sheet','sheets/characters/ali/default/sheet_v01.png','ready','generated',1)");
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'as', locked_at = 1 WHERE id = ?").run(c.lookId);
    // unused and locked: in place
    expect(await r.ok('look.update', { lookId: c.lookId, description: 'free edit' })).toEqual({ lookId: c.lookId, derived: false });
    useLook(r, c);
    const res = await r.call('look.update', { lookId: c.lookId, description: 'changed' });
    expect(code(res)).toBe('locked');
    expect(message(res)).toMatch(/1 shot/);
    expect(rows(r, 'SELECT description FROM look')[0]!['description']).toBe('free edit');
    const crops = { front: { x: 0, y: 0, w: 0.3, h: 1 }, back: { x: 0.3, y: 0, w: 0.3, h: 1 }, headshot: { x: 0.6, y: 0, w: 0.4, h: 1 } };
    expect(await r.ok('look.update', { lookId: c.lookId, panelCrops: crops })).toEqual({ lookId: c.lookId, derived: false });
    // a name-only edit of a used, locked look succeeds (04 §7, Q-2-26)
    expect(await r.ok('look.update', { lookId: c.lookId, name: 'Renamed' })).toEqual({ lookId: c.lookId, derived: false });
    expect(rows(r, 'SELECT name FROM look')[0]!['name']).toBe('Renamed');
    // the same value is not an edit
    expect(await r.ok('look.update', { lookId: c.lookId, description: 'free edit' })).toEqual({ lookId: c.lookId, derived: false });
  });

  it('variantKind (V4-T03): create stores and emits it, an unknown kind is refused, update sets/clears it even on a locked, used look, snapshot carries it with the shot look', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    expect(rows(r, 'SELECT variant_kind FROM look')[0]!['variant_kind']).toBeNull();
    const v = await r.ok<{ lookId: string }>('look.create', { subjectId: c.subjectId, name: 'Winter coat', variantKind: 'outfit' });
    expect(rows(r, 'SELECT variant_kind FROM look WHERE id = ?', v.lookId)[0]!['variant_kind']).toBe('outfit');
    const ev = rows(r, "SELECT payload_json FROM event WHERE type = 'look.upserted' AND entity_id = ?", v.lookId).map((x) => JSON.parse(x["payload_json"] as string));
    expect(ev[0]).toMatchObject({ variant_kind: 'outfit' });
    expect(code(await r.call('look.create', { subjectId: c.subjectId, name: 'Bad', variantKind: 'mood' }))).not.toBe('ok');
    expect(code(await r.call('look.update', { lookId: v.lookId, variantKind: 'mood' }))).not.toBe('ok');
    // locked and used: a label is still editable
    const sql = r.open.db.sqlite;
    sql.exec("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('as','image','sheet','sheets/characters/ali/v/sheet_v01.png','ready','generated',1)");
    sql.prepare("UPDATE look SET locked_sheet_asset_id = 'as', locked_at = 1 WHERE id = ?").run(v.lookId);
    useLook(r, { ...c, lookId: v.lookId });
    await r.ok('look.update', { lookId: v.lookId, variantKind: 'age' });
    expect(rows(r, 'SELECT variant_kind FROM look WHERE id = ?', v.lookId)[0]!['variant_kind']).toBe('age');
    const snap = await r.query<{ looks: { id: string; variant_kind: string | null }[]; shotLooks: { look_id: string }[] }>('project.snapshot', {});
    expect(snap.looks.find((l) => l.id === v.lookId)?.variant_kind).toBe('age');
    expect(snap.shotLooks.map((x) => x.look_id)).toContain(v.lookId);
    await r.ok('look.update', { lookId: v.lookId, variantKind: null });
    expect(rows(r, 'SELECT variant_kind FROM look WHERE id = ?', v.lookId)[0]!['variant_kind']).toBeNull();
  });

  it('asset edits mark dependent shots needs_review (V4-T06, DL-109)', async () => {
    const r = await boot();
    const c = await createSubject(r, 'character', 'Ali');
    const other = await createSubject(r, 'prop', 'Lamp');
    useLook(r, c);
    const sql = r.open.db.sqlite;
    const otherShot = ulid();
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?, 'sc', 'a2', 'SH03', 5, '{}')").run(otherShot);
    sql.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run(otherShot, other.subjectId, other.lookId);
    const shots = rows(r, 'SELECT shot_id, subject_id FROM shot_look');
    const mine = shots.find((x) => x['subject_id'] === c.subjectId)!['shot_id'] as string;
    const theirs = shots.find((x) => x['subject_id'] === other.subjectId)!['shot_id'] as string;
    const draftShot = ulid();
    sql.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?, 'sc', 'a1', 'SH02', 5, '{}')").run(draftShot);
    sql.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run(draftShot, c.subjectId, c.lookId);
    const stage = (id: string, status: string) =>
      sql.prepare("INSERT INTO stage_record (id,project_id,subject_type,subject_id,stage,status,updated_at) VALUES (?,?,'shot',?,'shot',?,1)").run(ulid(), r.projectId, id, status);
    stage(mine, 'confirmed');
    stage(theirs, 'confirmed');
    const st = (id: string) => rows(r, "SELECT status, reason FROM stage_record WHERE subject_id = ? AND stage = 'shot'", id)[0];
    const count = () => rows(r, "SELECT 1 FROM event WHERE type = 'stage.updated'").length;
    const reset = () => sql.prepare("UPDATE stage_record SET status = 'confirmed', reason = NULL WHERE subject_id = ?").run(mine);

    await r.ok('subject.update', { subjectId: c.subjectId, fields: { hair: 'short' } });
    expect(st(mine)).toEqual({ status: 'needs_review', reason: 'invalidated' });
    expect(st(theirs)).toMatchObject({ status: 'confirmed' });
    expect(count()).toBe(1);
    expect(rows(r, 'SELECT 1 FROM stage_record WHERE subject_id = ?', draftShot)).toHaveLength(0);

    reset();
    await r.ok('subject.update', { subjectId: c.subjectId, fields: { hair: 'short' } }); // identical value
    await r.ok('subject.update', { subjectId: c.subjectId, name: 'Ali B' });
    await r.ok('look.update', { lookId: c.lookId, name: 'Renamed' });
    expect(st(mine)).toMatchObject({ status: 'confirmed' });

    await r.ok('look.update', { lookId: c.lookId, variantKind: 'outfit' });
    expect(st(mine)).toEqual({ status: 'needs_review', reason: 'invalidated' });
    reset();
    await r.ok('look.update', { lookId: c.lookId, description: 'New coat' });
    expect(st(mine)).toMatchObject({ status: 'needs_review' });
  });

  describe('look.delete (DL-80)', () => {
    it('removes an unused extra look, its identity rows, soft-deletes the sheet card, keeps the folder', async () => {
      const r = await boot();
      const c = await createSubject(r, 'character', 'Ali');
      const x = await r.ok<{ lookId: string; cardId: string }>('look.create', { subjectId: c.subjectId, name: 'Suit' });
      r.open.db.sqlite
        .prepare("INSERT INTO identity (id, look_id, provider, kind, status, source_asset_id, created_at, updated_at) VALUES (?, ?, 'byteplus', 'byteplus_asset', 'active', 'a1', 1, 1)")
        .run(ulid(), x.lookId);
      const before = eventTypes(r).length;
      expect(await r.ok('look.delete', { lookId: x.lookId })).toEqual({ lookId: x.lookId });
      expect(eventTypes(r).slice(before)).toEqual(['look.removed', 'card.upserted']);
      expect(rows(r, 'SELECT id FROM look WHERE id = ?', x.lookId)).toHaveLength(0);
      expect(rows(r, 'SELECT id FROM identity WHERE look_id = ?', x.lookId)).toHaveLength(0);
      expect(rows(r, 'SELECT deleted_at FROM card WHERE id = ?', x.cardId)[0]!['deleted_at']).not.toBeNull();
      expect(rows(r, 'SELECT deleted_at FROM card WHERE id = ?', c.cardId)[0]!['deleted_at']).toBeNull();
      expect(existsSync(join(root(r), 'sheets/characters/ali/suit'))).toBe(true);
      const ev = rows(r, "SELECT payload_json FROM event WHERE type = 'look.removed'")[0]!;
      expect(JSON.parse(ev['payload_json'] as string)).toEqual({ id: x.lookId, subjectId: c.subjectId });
    });

    it('is `locked` while a shot uses the look, and while an approved scene froze it', async () => {
      const r = await boot();
      const c = await createSubject(r, 'character', 'Ali');
      const x = await r.ok<{ lookId: string }>('look.create', { subjectId: c.subjectId, name: 'Suit' });
      useLook(r, { ...c, lookId: x.lookId });
      const res = await r.call('look.delete', { lookId: x.lookId });
      expect(code(res)).toBe('locked');
      expect(message(res)).toBe('Used by 1 shot');
      const y = await r.ok<{ lookId: string }>('look.create', { subjectId: c.subjectId, name: 'Coat' });
      const sql = r.open.db.sqlite;
      sql.exec("INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('sc2','a1','S002_x',5)");
      sql.prepare("INSERT INTO scene_subject (scene_id, subject_id, look_id) VALUES ('sc2', ?, ?)").run(c.subjectId, y.lookId);
      const res2 = await r.call('look.delete', { lookId: y.lookId });
      expect(code(res2)).toBe('locked');
      expect(message(res2)).toBe('Used by 1 approved scene');
      expect(rows(r, 'SELECT id FROM look WHERE id = ?', y.lookId)).toHaveLength(1);
    });

    it('DL-85: the first look of a subject with two looks can be deleted; the only look and an unknown look are refused', async () => {
      const r = await boot();
      const c = await createSubject(r, 'character', 'Ali');
      await r.ok('look.create', { subjectId: c.subjectId, name: 'Suit' });
      expect(await r.ok('look.delete', { lookId: c.lookId })).toEqual({ lookId: c.lookId });
      expect(rows(r, 'SELECT id FROM look WHERE id = ?', c.lookId)).toHaveLength(0);
      expect(code(await r.call('look.delete', { lookId: ulid() }))).toBe('invalid_request');
      const d = await createSubject(r, 'prop', 'Lamp');
      const res = await r.call('look.delete', { lookId: d.lookId });
      expect(code(res)).toBe('invalid_request');
      expect(message(res)).toMatch(/last look/);
      expect(rows(r, 'SELECT id FROM look WHERE id = ?', d.lookId)).toHaveLength(1);
    });
  });
});
