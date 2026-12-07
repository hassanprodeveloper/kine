import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LookRowSchema, SubjectRowSchema, type SubjectFields } from '@kine/schema';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import type { EmitInput } from '../events/log';
import type { ProjectTx } from '../project/hooks';
import { ELEMENTS_NODE_POS } from './layout';
import { createLook, createSubjectWithDefaultLook, linkSceneSubjects, lookUse, subjectUsage, userFields } from './subjects';

let dir: string;
let db: SqliteDb;
let tx: ProjectTx;
let emitted: EmitInput[];
const ctx = () => ({ now: 1000, emit: (i: EmitInput[]) => void emitted.push(...i) });
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-subjects-'));
  db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, resolve(__dirname, '../../../../migrations/project'));
  tx = { sqlite: db, orm: undefined as never };
  emitted = [];
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const fields = (): SubjectFields => userFields({ role: 'lead' });
const types = () => emitted.map((e) => e.type);

describe('createSubjectWithDefaultLook (Q-2-12, Q-2-44)', () => {
  it('creates the one Elements node first (ready, idem elements:root, ref_id NULL), then subject, first look "Variant 1" and sheet card', () => {
    const r = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    expect(types()).toEqual(['node.upserted', 'subject.upserted', 'look.upserted', 'card.upserted']);
    const node = db.prepare('SELECT * FROM node').get() as Record<string, unknown>;
    expect(node).toMatchObject({ id: r.nodeId, type: 'elements', canvas: 'root', ref_id: null, idem_key: 'elements:root', state: 'ready', ...ELEMENTS_NODE_POS });
    const subject = SubjectRowSchema.parse(db.prepare('SELECT * FROM subject').get());
    expect(subject).toMatchObject({ id: r.subjectId, kind: 'character', name: 'Ali', slug: 'ali', node_id: r.nodeId, deleted_at: null });
    expect(subject.fields_json['role']).toEqual({ value: 'lead', source: 'user', missing: false });
    const look = LookRowSchema.parse(db.prepare('SELECT * FROM look').get());
    expect(look).toMatchObject({ id: r.lookId, subject_id: r.subjectId, name: 'Variant 1', slug: 'variant-1', description: '', locked_sheet_asset_id: null, panel_crops_json: null, references_json: null });
    expect(db.prepare('SELECT * FROM card').get()).toMatchObject({ id: r.cardId, node_id: r.nodeId, kind: 'sheet', look_id: r.lookId, shot_id: null, take_count: 0, deleted_at: null });
    expect(r.sheetFolder).toBe('sheets/characters/ali/variant-1');
  });

  it('a second subject adds no node; both subjects point at the Elements node and no sheet node exists (DL-70)', () => {
    const a = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    const b = createSubjectWithDefaultLook(tx, ctx(), { kind: 'prop', name: 'Lamp', fields: fields() });
    expect(db.prepare("SELECT COUNT(*) AS c FROM node WHERE type='elements'").get()).toEqual({ c: 1 });
    expect(db.prepare("SELECT COUNT(*) AS c FROM node WHERE type='sheet'").get()).toEqual({ c: 0 });
    expect(a.nodeId).toBe(b.nodeId);
    expect(db.prepare('SELECT DISTINCT node_id FROM subject').all()).toEqual([{ node_id: a.nodeId }]);
  });

  it('slugs are unique per kind, case-insensitively, soft-deleted subjects included', () => {
    const a = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    const b = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'ALI', fields: fields() });
    const p = createSubjectWithDefaultLook(tx, ctx(), { kind: 'prop', name: 'Ali', fields: fields() });
    db.prepare('UPDATE subject SET deleted_at = 1 WHERE id = ?').run(b.subjectId);
    const c = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'ali', fields: fields() });
    const slugs = db.prepare('SELECT id, slug FROM subject').all() as { id: string; slug: string }[];
    const slugOf = (id: string) => slugs.find((s) => s.id === id)!.slug;
    expect([slugOf(a.subjectId), slugOf(b.subjectId), slugOf(p.subjectId), slugOf(c.subjectId)]).toEqual(['ali', 'ali-2', 'ali', 'ali-3']);
  });
});

describe('createLook', () => {
  it('adds a look and its sheet card in the same transaction; slug unique within the subject (-2)', () => {
    const s = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    emitted = [];
    const a = createLook(tx, ctx(), { subjectId: s.subjectId, name: 'Suit', description: 'navy' });
    const b = createLook(tx, ctx(), { subjectId: s.subjectId, name: 'suit' });
    expect(types()).toEqual(['look.upserted', 'card.upserted', 'look.upserted', 'card.upserted']);
    const slugs = (db.prepare('SELECT id, slug FROM look').all() as { id: string; slug: string }[]);
    expect(slugs.find((l) => l.id === a.lookId)!.slug).toBe('suit');
    expect(slugs.find((l) => l.id === b.lookId)!.slug).toBe('suit-2');
    expect(db.prepare('SELECT COUNT(*) AS c FROM card WHERE look_id = ?').get(a.lookId)).toEqual({ c: 1 });
    expect(a.sheetFolder).toBe('sheets/characters/ali/suit');
    expect(b.sheetFolder).toBe('sheets/characters/ali/suit-2');
  });
  it('records derived_from_look_id when given', () => {
    const s = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    const d = createLook(tx, ctx(), { subjectId: s.subjectId, name: 'default', derivedFromLookId: s.lookId });
    expect(db.prepare('SELECT derived_from_look_id AS d FROM look WHERE id = ?').get(d.lookId)).toEqual({ d: s.lookId });
  });
  it('names the entity for an unknown or deleted subject', () => {
    expect(() => createLook(tx, ctx(), { subjectId: 'nope', name: 'x' })).toThrow(/unknown subject nope/);
    const s = createSubjectWithDefaultLook(tx, ctx(), { kind: 'prop', name: 'Lamp', fields: fields() });
    db.prepare('UPDATE subject SET deleted_at = 1').run();
    expect(() => createLook(tx, ctx(), { subjectId: s.subjectId, name: 'x' })).toThrow(/unknown subject/);
  });
});

describe('linkSceneSubjects and usage', () => {
  it('links once (idempotent) and counts shot_look rows', () => {
    const s = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    db.exec(`INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','sc','a0','SH01',5,'{}');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h2','sc','a1','SH02',5,'{}');`);
    expect(linkSceneSubjects(tx, ctx(), { sceneId: 'sc', subjectIds: [s.subjectId, s.subjectId] })).toBe(1);
    expect(linkSceneSubjects(tx, ctx(), { sceneId: 'sc', subjectIds: [s.subjectId] })).toBe(0);
    expect(db.prepare('SELECT COUNT(*) AS c FROM scene_subject').get()).toEqual({ c: 1 });
    expect(subjectUsage(tx, s.subjectId)).toBe(0);
    expect(lookUse(tx, s.lookId)).toEqual({ shots: 0, scenes: 0 });
    db.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run('h1', s.subjectId, s.lookId);
    db.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run('h2', s.subjectId, s.lookId);
    expect(subjectUsage(tx, s.subjectId)).toBe(2);
    expect(lookUse(tx, s.lookId)).toEqual({ shots: 2, scenes: 0 });
  });
  it('lookUse counts shot_look rows and approved scenes that froze the look; unapproved or other-look links do not count', () => {
    const s = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    const other = createLook(tx, ctx(), { subjectId: s.subjectId, name: 'alt' });
    db.exec(`INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('a','a0','S001_a',5), ('b','a1','S002_b',5), ('c','a2','S003_c',NULL);
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','a','a0','SH01',5,'{}');`);
    db.prepare('INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES (?,?,?)').run('h1', s.subjectId, s.lookId);
    const link = db.prepare('INSERT INTO scene_subject (scene_id,subject_id,look_id) VALUES (?,?,?)');
    link.run('a', s.subjectId, s.lookId);
    link.run('b', s.subjectId, other.lookId);
    link.run('c', s.subjectId, s.lookId);
    expect(lookUse(tx, s.lookId)).toEqual({ shots: 1, scenes: 1 });
    expect(lookUse(tx, other.lookId)).toEqual({ shots: 0, scenes: 1 });
  });
  it('refuses to link subjects to an approved scene (locked, W19)', () => {
    const s = createSubjectWithDefaultLook(tx, ctx(), { kind: 'character', name: 'Ali', fields: fields() });
    db.exec("INSERT INTO scene (id,order_key,folder_name,approved_at) VALUES ('ap','a0','S001_x',5)");
    expect(() => linkSceneSubjects(tx, ctx(), { sceneId: 'ap', subjectIds: [s.subjectId] })).toThrow(/approved/);
    expect(db.prepare('SELECT COUNT(*) AS c FROM scene_subject').get()).toEqual({ c: 0 });
  });
  it('rejects an unknown scene or subject naming it', () => {
    expect(() => linkSceneSubjects(tx, ctx(), { sceneId: 'nope', subjectIds: [] })).toThrow(/unknown scene nope/);
    db.exec("INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x')");
    expect(() => linkSceneSubjects(tx, ctx(), { sceneId: 'sc', subjectIds: ['nope'] })).toThrow(/unknown subject nope/);
  });
});

describe('userFields (Q-2-10)', () => {
  it('writes every known key; blank or null is a missing field, text is source user and not missing', () => {
    const f = userFields({ role: 'lead', ageRange: '  ', look: null });
    expect(f['role']).toEqual({ value: 'lead', source: 'user', missing: false });
    expect(f['ageRange']).toEqual({ value: null, source: 'user', missing: true });
    expect(f['look']).toEqual({ value: null, source: 'user', missing: true });
    expect(Object.keys(f)).toEqual(['role', 'ageRange', 'look', 'personality', 'voiceDescription']);
  });
});
