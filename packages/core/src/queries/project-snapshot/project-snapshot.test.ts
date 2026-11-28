// project.snapshot contributors of slice 2 (Q-2-41, Q-2-42): subjects, looks, identities and the sheet cards/takes/attempts.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { snapshotSectionSchemas } from '@kine/schema';
import { runMigrations } from '../../db/migrate';
import { openSqlite, type SqliteDb } from '../../db/sqlite';
import { createLook, createSubjectWithDefaultLook, userFields } from '../../domain/subjects';
import type { ProjectDb } from '../../project/db';
import { buildContributors } from '../project-snapshot';
import { contributor as attempts } from './attempts';
import { contributor as cards } from './cards';
import { contributor as identities } from './identities';
import { contributor as looks } from './looks';
import { contributor as nodes } from './nodes';
import { contributor as subjects } from './subjects';
import { contributor as takes } from './takes';

let dir: string;
let sqlite: SqliteDb;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-snap-'));
  sqlite = openSqlite(join(dir, 'project.db'));
  runMigrations(sqlite, resolve(__dirname, '../../../../../migrations/project'));
  db = { sqlite } as unknown as ProjectDb;
});
afterEach(() => {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

const ctx = { now: 10, emit: () => undefined };
const tx = () => ({ sqlite, orm: undefined as never });

describe('slice-2 snapshot contributors', () => {
  it('have the keys the renderer slices use, and every key has a section schema', () => {
    const all = [subjects, looks, identities, cards, takes, attempts];
    expect(all.map((c) => c.key)).toEqual(['subjects', 'looks', 'identities', 'cards', 'takes', 'attempts']);
    for (const c of all) expect(snapshotSectionSchemas[c.key], c.key).toBeDefined();
    expect(() => buildContributors({ a: { contributor: subjects }, b: { contributor: subjects } })).toThrow(/duplicate/);
  });

  it('are empty on a new project', () => {
    for (const c of [subjects, looks, identities, cards, takes, attempts]) expect(c.read(db), c.key).toEqual([]);
  });

  it('return subjects, looks, identities and sheet cards/takes/attempts, validated by the section schemas', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({ role: 'lead' }) });
    const gone = createSubjectWithDefaultLook(tx(), ctx, { kind: 'prop', name: 'Lamp', fields: userFields({}) });
    const suit = createLook(tx(), ctx, { subjectId: a.subjectId, name: 'Suit' });
    sqlite.exec(`INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('as','image','sheet','sheets/characters/ali/default/sheet_v01.png','ready','generated',1);
      INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES ('tk','${a.cardId}',1,'standard','{"secret":"x"}','ready','as',1);
      INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('at','tk',1,'user','ready',1);
      INSERT INTO identity (id,look_id,provider,kind,status,source_asset_id,created_at,updated_at) VALUES ('i1','${a.lookId}','byteplus','byteplus_asset','pending','as',1,1);`);
    sqlite.prepare('UPDATE subject SET deleted_at = 1 WHERE id = ?').run(gone.subjectId);

    const read = (c: { key: string; read(d: ProjectDb): unknown }) => snapshotSectionSchemas[c.key]!.parse(c.read(db)) as Record<string, unknown>[];
    expect(read(subjects).map((s) => s['id'])).toEqual([a.subjectId]);
    expect(read(subjects)[0]).toMatchObject({ name: 'Ali', slug: 'ali', node_id: a.nodeId });
    expect(read(looks).map((l) => l['id'])).toEqual([a.lookId, suit.lookId]);
    expect(read(identities)).toEqual([expect.objectContaining({ id: 'i1', look_id: a.lookId, status: 'pending', error: null })]);
    expect(read(cards).map((c) => c['look_id'])).toEqual([a.lookId, suit.lookId]);
    expect(read(takes)).toEqual([expect.objectContaining({ id: 'tk', card_id: a.cardId, output_asset_id: 'as' })]);
    expect(JSON.stringify(read(takes))).not.toContain('secret');
    expect(read(attempts)).toEqual([expect.objectContaining({ id: 'at', take_id: 'tk', state: 'ready' })]);
  });

  it('leave shot cards and soft-deleted takes out', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    sqlite.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('sn','shots','root','shots:s','ready','none',1,1);
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('shotcard','sn','shot_video','h');
      INSERT INTO take (id,card_id,number,kind,request_json,status,created_at,deleted_at) VALUES ('old','${a.cardId}',1,'standard','{}','ready',1,5);
      INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('shottake','shotcard',1,'draft','{}','ready',1);`);
    expect(cards.read(db)).toHaveLength(1);
    expect(takes.read(db)).toEqual([]);
  });

  it('the nodes contributor leaves out the sheet node of a soft-deleted subject only (Q-2-69)', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    const b = createSubjectWithDefaultLook(tx(), ctx, { kind: 'prop', name: 'Lamp', fields: userFields({}) });
    sqlite.prepare('UPDATE subject SET deleted_at = 1 WHERE id = ?').run(b.subjectId);
    expect((nodes.read(db) as { id: string }[]).map((n) => n.id)).toEqual([a.nodeId]);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM node').get()).toEqual({ c: 2 });
  });
});
