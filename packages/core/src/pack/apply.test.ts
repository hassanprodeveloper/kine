// applyPack (V8-T10, CT-03) on a migrated in-memory project db; no network.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as schema from '../project/schema';
import { applyPack } from './apply';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
const events: { type: string; entityId: string; data: unknown }[] = [];
const env = { projectId: 'p', now: 9, emit: ((i: unknown) => void events.push(...(i as typeof events))) as never };
const one = (sql: string, ...a: unknown[]) => db.prepare(sql).get(...a) as Record<string, unknown> | undefined;
const all = (sql: string, ...a: unknown[]) => db.prepare(sql).all(...a) as Record<string, unknown>[];

beforeEach(() => {
  events.length = 0;
  db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(SQL);
  const cols = (db.prepare('PRAGMA table_info(project)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull === 1 && c.dflt_value === null).map((c) => c.name);
  const known: Record<string, string> = { id: "'p'", name: "'n'", title: "'n'", folder_name: "'p'" };
  db.exec(`INSERT INTO project (${cols.join(',')}) VALUES (${cols.map((c) => known[c] ?? "'x'").join(',')})`);
  db.prepare("INSERT INTO scene (id, order_key, folder_name, slugline) VALUES ('sc','a','sc','INT. X')").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n','shots','c','k','ready',1,1)").run();
  db.prepare("INSERT INTO subject (id, kind, name, slug, node_id) VALUES ('s1','character','Ann','ann','n')").run();
  db.prepare("INSERT INTO subject (id, kind, name, slug, node_id) VALUES ('s2','character','Bob','bob','n')").run();
  for (const id of ['a', 'b', 'c']) {
    db.prepare("INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, prompt_override, spec_json) VALUES (?,?,?,?,5,'x',?)").run(id, 'sc', id, id, JSON.stringify({ subjectAction: `act ${id}` }));
    db.prepare('INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES (?,?,?,?,0)').run(`c${id}`, 'n', 'shot_video', id);
    db.prepare("INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES (?,?,?,?,?,?,1)").run(`st${id}`, 'p', 'shot', id, 'shot', 'confirmed');
  }
  db.prepare("INSERT INTO stage_record (id, project_id, subject_type, subject_id, stage, status, updated_at) VALUES ('stp','p','scene','sc','plan','confirmed',1)").run();
});
afterEach(() => db.close());

const ref = (id: string) => ({ role: 'character', subjectId: `s-${id}`, lookId: `l-${id}`, assetId: `a-${id}`, purpose: 'identity' });
const tx = () => ({ sqlite: db as never, orm: drizzle(db, { schema }) as never });

describe('applyPack', () => {
  it('merges three one-cut shots into the first', () => {
    db.prepare("INSERT INTO look (id, subject_id, name, slug) VALUES ('l1','s1','L','l')").run();
    const look = 'l1';
    db.prepare('INSERT INTO shot_look (shot_id, subject_id, look_id) VALUES (?,?,?)').run('a', 's1', look);
    db.prepare('INSERT INTO shot_look (shot_id, subject_id, look_id) VALUES (?,?,?)').run('b', 's1', look);
    db.prepare('INSERT INTO shot_look (shot_id, subject_id, look_id) VALUES (?,?,?)').run('c', 's2', look);
    db.prepare("INSERT INTO dialogue_line (id, scene_id, shot_id, speaker_subject_id, order_key, text) VALUES ('d1','sc','c','s1','a','Hi')").run();

    const r = applyPack(tx(), env, 'sc', [['a', 'b', 'c'], ['solo']]);
    expect(r).toEqual({ shotIds: ['a'], removedShotIds: ['b', 'c'] });
    expect(all('SELECT ord,start_sec,end_sec FROM shot_cut WHERE shot_id = ? ORDER BY ord', 'a')).toEqual([
      { ord: 1, start_sec: 0, end_sec: 5 }, { ord: 2, start_sec: 5, end_sec: 10 }, { ord: 3, start_sec: 10, end_sec: 15 },
    ]);
    expect(one('SELECT duration_sec, prompt_override FROM shot WHERE id = ?', 'a')).toEqual({ duration_sec: 15, prompt_override: null });
    expect(all('SELECT subject_id FROM shot_look WHERE shot_id = ? ORDER BY subject_id', 'a').map((x) => x['subject_id'])).toEqual(['s1', 's2']);
    expect(one("SELECT shot_id FROM dialogue_line WHERE id = 'd1'")).toEqual({ shot_id: 'a' });
    for (const id of ['b', 'c']) {
      expect(one('SELECT 1 FROM shot WHERE id = ?', id)).toBeUndefined();
      expect(all('SELECT 1 FROM shot_cut WHERE shot_id = ?', id)).toHaveLength(0);
      expect(all("SELECT 1 FROM stage_record WHERE subject_id = ?", id)).toHaveLength(0);
      expect(one('SELECT deleted_at FROM card WHERE id = ?', `c${id}`)).toEqual({ deleted_at: 9 });
    }
    expect(db.pragma('foreign_key_check')).toEqual([]);
    expect(one("SELECT status FROM stage_record WHERE subject_id = 'sc'")).toEqual({ status: 'needs_review' });
    expect(events.map((e) => e.type)).toContain('shot.upserted');
    expect(one('SELECT COUNT(*) AS n FROM take')).toEqual({ n: 0 });
  });
  it('soft-deleted cards emit shot_id null; the merged shot needs review; cuts keep dialogue and refs', () => {
    for (const id of ['a', 'b', 'c']) {
      db.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,dialogue,refs_json) VALUES (?,?,1,0,5,?,?,?)").run(`k${id}`, id, `act ${id}`, `line ${id}`, JSON.stringify([ref(id)]));
    }
    applyPack(tx(), env, 'sc', [['a', 'b', 'c']]);
    const ups = events.filter((e) => e.type === 'card.upserted');
    expect(ups.map((e) => [e.entityId, e.data])).toEqual([['cb', { shot_id: null }], ['cc', { shot_id: null }]]);
    expect(one('SELECT deleted_at, shot_id FROM card WHERE id = ?', 'cb')).toEqual({ deleted_at: 9, shot_id: null });
    expect(one("SELECT status FROM stage_record WHERE subject_type = 'shot' AND subject_id = 'a'")).toEqual({ status: 'needs_review' });
    const cuts = all('SELECT dialogue, refs_json FROM shot_cut WHERE shot_id = ? ORDER BY ord', 'a');
    expect(cuts.map((c) => c['dialogue'])).toEqual(['line a', 'line b', 'line c']);
    expect(cuts.map((c) => JSON.parse(c['refs_json'] as string))).toEqual([[ref('a')], [ref('b')], [ref('c')]]);
  });
  it('leaves a single-shot group untouched and creates no job, attempt or take', () => {
    db.prepare("INSERT INTO shot_cut (id,shot_id,ord,start_sec,end_sec,action,refs_json) VALUES ('ks','a',1,0,5,'solo act','[]')").run();
    const snap = () => [one("SELECT * FROM shot WHERE id = 'a'"), all("SELECT * FROM shot_cut WHERE shot_id = 'a'"), all("SELECT * FROM card WHERE shot_id = 'a'"), all("SELECT status FROM stage_record WHERE subject_id = 'a'")];
    const count = () => ['job', 'attempt', 'take'].map((t) => (one(`SELECT COUNT(*) AS n FROM ${t}`) as { n: number }).n);
    const before = snap();
    const n = count();
    expect(applyPack(tx(), env, 'sc', [['a'], ['b', 'c']])).toEqual({ shotIds: ['b'], removedShotIds: ['c'] });
    expect(snap()).toEqual(before);
    expect(count()).toEqual(n);
  });
});
