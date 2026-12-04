// project.snapshot contributors of slice 2 (Q-2-41, Q-2-42): subjects, looks, identities and the sheet cards/takes/attempts;
// the shot rows and shot cards/takes/attempts of every scene (S2-T04d, W22).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { projectSnapshotSchema, snapshotSectionSchemas } from '@kine/schema';
import { runMigrations } from '../../db/migrate';
import { openSqlite, type SqliteDb } from '../../db/sqlite';
import { createLook, createSubjectWithDefaultLook, userFields } from '../../domain/subjects';
import type { ProjectDb } from '../../project/db';
import { buildContributors, query as projectSnapshot } from '../project-snapshot';
import { contributor as attempts } from './attempts';
import { contributor as cards } from './cards';
import { contributor as identities } from './identities';
import { contributor as lessons } from './lessons';
import { contributor as looks } from './looks';
import { contributor as sceneSubjects } from './scene-subjects';
import { contributor as nodes } from './nodes';
import { contributor as shots } from './shots';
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

  it('sequences: a new project lists the implicit sequence, validated by its section schema', async () => {
    const { contributor } = await import('./sequences');
    const rows = contributor.read(db) as unknown[];
    expect(rows).toEqual([{ id: 'implicit_sequence', project_id: '', ord: 0, title: '', act_label: null, summary: '', status: 'draft' }]);
    expect(snapshotSectionSchemas['sequences']!.safeParse(rows).success).toBe(true);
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

  it('keeps companion cards, their takes and attempts after reopen (DL-98 (3))', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    sqlite.exec(`INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('ax','image','sheet','sheets/characters/ali/default/sheet_extend_v01.png','ready','generated',1);
      INSERT INTO card (id,node_id,kind,look_id,take_count) VALUES ('cc','${a.nodeId}','sheet_companion','${a.lookId}',1);
      INSERT INTO take (id,card_id,number,kind,request_json,status,output_asset_id,created_at) VALUES ('tx','cc',1,'standard','{}','ready','ax',1);
      INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('ax1','tx',1,'user','ready',1);`);
    const read = (c: { key: string; read(d: ProjectDb): unknown }) => snapshotSectionSchemas[c.key]!.parse(c.read(db)) as Record<string, unknown>[];
    expect(read(cards).map((c) => c['id'])).toContain('cc');
    expect(read(takes)).toEqual([expect.objectContaining({ id: 'tx', card_id: 'cc', status: 'ready' })]);
    expect(read(attempts)).toEqual([expect.objectContaining({ id: 'ax1', take_id: 'tx' })]);
  });

  it('shots: a row with malformed settings JSON fails schema validation instead of a raw SyntaxError', () => {
    sqlite.exec(`INSERT INTO scene (id,order_key,folder_name) VALUES ('sc','a0','S001_x');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,settings_json,spec_json) VALUES ('sh','sc','a0','SH01',5,'{not json','{}');`);
    expect(() => shots.read(db)).toThrow(/settings_json|JSON/i);
    expect(() => shots.read(db)).not.toThrow(SyntaxError);
  });

  it('leave soft-deleted sheet takes and shot cards without a shot row out', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    sqlite.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('sn','shots','root','shots:s','ready','none',1,1);
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('shotcard','sn','shot_video','h');
      INSERT INTO take (id,card_id,number,kind,request_json,status,created_at,deleted_at) VALUES ('old','${a.cardId}',1,'standard','{}','ready',1,5);
      INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('shottake','shotcard',1,'draft','{}','ready',1);`);
    expect(cards.read(db)).toHaveLength(1);
    expect(takes.read(db)).toEqual([]);
  });

  it('the nodes contributor keeps the one Elements node and leaves out legacy sheet nodes (DL-70)', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    createSubjectWithDefaultLook(tx(), ctx, { kind: 'prop', name: 'Lamp', fields: userFields({}) });
    sqlite.exec("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('old','sheet','root','sheet:old','ready','none',1,1)");
    expect((nodes.read(db) as { id: string }[]).map((n) => n.id)).toEqual([a.nodeId]);
    expect(sqlite.prepare('SELECT COUNT(*) AS c FROM node').get()).toEqual({ c: 2 });
  });

  it('the sceneSubjects contributor lists scene_subject rows of live subjects (DL-70)', () => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    const b = createSubjectWithDefaultLook(tx(), ctx, { kind: 'prop', name: 'Lamp', fields: userFields({}) });
    sqlite.exec("INSERT INTO scene (id, order_key, folder_name) VALUES ('sc','a','S-sc')");
    sqlite.prepare("INSERT INTO scene_subject (scene_id, subject_id) VALUES ('sc', ?), ('sc', ?)").run(a.subjectId, b.subjectId);
    sqlite.prepare('UPDATE subject SET deleted_at = 1 WHERE id = ?').run(b.subjectId);
    expect(sceneSubjects.read(db)).toEqual([{ sceneId: 'sc', subjectId: a.subjectId }]);
  });
});

describe('shot rows in the project snapshot (S2-T04d, W22)', () => {
  // A fake handler context: the open project is this test database.
  const qctx = () =>
    ({ projectId: 'p', now: 10, engine: { get: () => ({ current: () => ({ db, events: { store: { lastSeq: () => 0 } } }) }) } }) as never;
  const take = (id: string, card: string, n: number, at: number, deleted: number | null = null) =>
    `INSERT INTO take (id,card_id,number,kind,request_json,status,created_at,deleted_at) VALUES ('${id}','${card}',${n},'draft','{"secret":"x"}','ready',${at},${deleted ?? 'NULL'});`;
  const attempt = (id: string, takeId: string, at: number) =>
    `INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('${id}','${takeId}',1,'user','ready',${at});`;
  /** One sheet card, a scene with two shots (one soft-deleted card, one soft-deleted take) and a second scene with one shot. */
  const seed = (): string => {
    const a = createSubjectWithDefaultLook(tx(), ctx, { kind: 'character', name: 'Ali', fields: userFields({}) });
    sqlite.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','P','p',1,1,1);
      INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('sn','shots','root','shots:sc','ready','none',1,1);
      INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('sn2','shots','root','shots:sc2','ready','none',1,1);
      INSERT INTO scene (id,order_key,folder_name,shots_node_id) VALUES ('sc','a','S01','sn');
      INSERT INTO scene (id,order_key,folder_name,shots_node_id) VALUES ('sc2','b','S02','sn2');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,settings_json,chain_prev) VALUES ('h2','sc','b','SH02',10,'{"a":1}','{"r":"720p"}',1);
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json,prompt_override) VALUES ('h1','sc','a','SH01',5,'{}','first');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('hx','sc2','a','SH01',4,'{}');
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','sn','shot_video','h1');
      INSERT INTO card (id,node_id,kind,shot_id,deleted_at) VALUES ('cgone','sn','shot_video','h2',3);
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c2','sn','shot_video','h2');
      INSERT INTO card (id,node_id,kind,shot_id) VALUES ('cx','sn2','shot_video','hx');
      ${take('t1', 'c1', 1, 2)} ${take('tdel', 'c1', 2, 3, 4)} ${take('t2', 'c2', 1, 4)} ${take('tg', 'cgone', 1, 1)} ${take('tx', 'cx', 1, 1)}
      ${attempt('a1', 't1', 2)} ${attempt('adel', 'tdel', 3)} ${attempt('ag', 'tg', 1)} ${attempt('ax', 'tx', 1)}
      ${take('st', a.cardId, 1, 1)} ${attempt('sa', 'st', 1)}`);
    return a.cardId;
  };

  it('has a registered section schema and is empty on a new project', () => {
    expect(shots.key).toBe('shots');
    expect(snapshotSectionSchemas['shots']).toBeDefined();
    expect(shots.read(db)).toEqual([]);
  });

  it('holds the shot rows of every scene, after the unchanged sheet rows, and parses', async () => {
    const sheetCardId = seed();
    type Rows = Record<string, ({ id: string } & Record<string, unknown>)[]>;
    const snap = (await projectSnapshot.handle(qctx(), {})) as unknown as Rows;
    // The strict section schemas fix each row's shape (the event-patch shapes), so seeded and patched rows agree.
    expect(projectSnapshotSchema().safeParse(snap).success).toBe(true);
    // Every shot-section row, written out by hand (the sheet rows come first and are checked above).
    const shotRow = (id: string, sceneId: string, order: string, folder: string, duration: number, over: Record<string, unknown>) => ({
      id, scene_id: sceneId, order_key: order, folder_name: folder, duration_sec: duration, model_id: null, settings: {}, spec: {}, prompt_override: null,
      chain_prev: false, stale_chain_at: null, status: 'draft_spec', approved_at: null, ...over,
    });
    expect(snap['shots']).toEqual([
      shotRow('h1', 'sc', 'a', 'SH01', 5, { prompt_override: 'first' }),
      shotRow('h2', 'sc', 'b', 'SH02', 10, { settings: { r: '720p' }, spec: { a: 1 }, chain_prev: true }),
      shotRow('hx', 'sc2', 'a', 'SH01', 4, {}),
    ]);
    const cardRow = (id: string, nodeId: string, shotId: string, waitingOn: string | null = null) => ({
      id, node_id: nodeId, kind: 'shot_video', look_id: null, shot_id: shotId, selected_take_id: null, current_take_id: null, take_count: 0, waitingOn,
    });
    expect(snap['cards']!.slice(1)).toEqual([cardRow('c1', 'sn', 'h1'), cardRow('c2', 'sn', 'h2', 'SH01'), cardRow('cx', 'sn2', 'hx')]);
    const takeRow = (id: string, cardId: string, createdAt: number) => ({
      id, card_id: cardId, number: 1, variant_index: 0, kind: 'draft', parent_take_id: null, model_id: null, provider: null, status: 'ready',
      output_asset_id: null, approved_at: null, created_at: createdAt, finished_at: null,
    });
    expect(snap['takes']!.slice(1)).toEqual([takeRow('tg', 'cgone', 1), takeRow('t1', 'c1', 2), takeRow('t2', 'c2', 4), takeRow('tx', 'cx', 1)]);
    const attemptRow = (id: string, takeId: string, createdAt: number) => ({
      id, take_id: takeId, number: 1, trigger: 'user', state: 'ready', pause_reason: null, auto_retry_count: 0, next_retry_at: null,
      created_at: createdAt, submitted_at: null, finished_at: null,
    });
    expect(snap['attempts']!.slice(1)).toEqual([attemptRow('ag', 'tg', 1), attemptRow('a1', 't1', 2), attemptRow('ax', 'tx', 1)]);
    // The soft-deleted card is out; its take and attempt stay; the soft-deleted take and its attempt are out.
    expect(snap['cards']!.map((r) => r.id)).toEqual([sheetCardId, 'c1', 'c2', 'cx']);
    expect(snap['takes']!.map((r) => r.id)).toEqual(['st', 'tg', 't1', 't2', 'tx']);
    expect(snap['attempts']!.map((r) => r.id)).toEqual(['sa', 'ag', 'a1', 'ax']);
    expect(JSON.stringify(snap['takes'])).not.toContain('secret');
  });

  it('lessons lists every lesson of the film, any status, validated by the section schema', () => {
    expect(lessons.read(db)).toEqual([]);
    sqlite.exec(`INSERT INTO lesson (id,text,status,category,scope_kind,created_at,updated_at) VALUES ('L1','Keep it red.','approved','composition','film',2,2), ('L2','Keep it blue.','retired','composition','film',1,3)`);
    const rows = snapshotSectionSchemas['lessons']!.parse(lessons.read(db)) as { id: string; status: string }[];
    expect(rows.map((r) => [r.id, r.status])).toEqual([['L2', 'retired'], ['L1', 'approved']]);
  });
});
