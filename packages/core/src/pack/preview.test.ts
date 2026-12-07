// packPreview (V8-T09, CT-02) on a migrated project db with a stub engine; no network, no write.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ModelManifest } from '@kine/schema';
import { manifest as seedance } from '../providers/byteplus/models/seedance-2-0';
import { packPreview } from './preview';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

const demo = { ...seedance, id: 'demo-a', displayName: 'Demo A', demo: true } as ModelManifest;
const demoB = { ...seedance, id: 'demo-b', displayName: 'Demo B', demo: true } as ModelManifest;
const MODELS = [seedance, demo, demoB];
const engine = (() => {
  const catalog = { get: (id: string) => MODELS.find((m) => m.id === id), models: () => MODELS, availability: () => MODELS.map((m) => ({ modelId: m.id, available: true })) };
  const settings = { get: (k: string) => (k === 'defaults' ? { videoModel: null } : []) };
  return { has: () => false, get: (k: string) => (k === 'catalog' ? catalog : settings) };
})();

let db: InstanceType<typeof Database>;
beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  const cols = (db.prepare('PRAGMA table_info(project)').all() as { name: string; notnull: number; dflt_value: unknown }[]).filter((c) => c.notnull === 1 && c.dflt_value === null).map((c) => c.name);
  const known: Record<string, string> = { id: "'p'", name: "'n'", title: "'n'", folder_name: "'p'" };
  db.exec(`INSERT INTO project (${cols.join(',')}) VALUES (${cols.map((c) => known[c] ?? "'x'").join(',')})`);
  db.prepare("INSERT INTO scene (id, order_key, folder_name, slugline) VALUES ('sc','a','sc','INT. X')").run();
  db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n','shots','c','k','ready',1,1)").run();
});
afterEach(() => db.close());

const addShot = (id: string, dur: number, model: string | null, takes = 0) => {
  db.prepare("INSERT INTO shot (id, scene_id, order_key, folder_name, duration_sec, model_id, spec_json) VALUES (?,?,?,?,?,?,'{}')").run(id, 'sc', id, id, dur, model);
  db.prepare("INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES (?,?,?,?,?)").run(`c${id}`, 'n', 'shot_video', id, takes);
};
const run = () => packPreview(engine, db as never, 'sc');

describe('packPreview', () => {
  it('three take-less 5 s shots merge into one group', () => {
    for (const id of ['a', 'b', 'c']) addShot(id, 5, 'demo-a');
    const before = db.prepare('SELECT total_changes() AS n').get();
    const r = run();
    expect(r.groups).toEqual([{ shotIds: ['a', 'b', 'c'], durationSec: 15, cuts: 3, modelId: 'demo-a', flags: [] }]);
    expect(r.current).toMatchObject({ amount: 3, confidence: 'exact' });
    expect(r.packed).toMatchObject({ amount: 1, confidence: 'exact' });
    expect(r.changed).toBe(true);
    expect(db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  });
  it('a shot with a take is its own fixed group and in neither quote', () => {
    addShot('a', 5, 'demo-a');
    addShot('b', 5, 'demo-a', 1);
    addShot('c', 5, 'demo-a');
    const r = run();
    expect(r.groups.map((g) => g.shotIds)).toEqual([['a'], ['b'], ['c']]);
    expect(r.groups[1]!.flags).toContain('fixed');
    expect(r.current.amount).toBe(2);
    expect(r.packed.amount).toBe(2);
    expect(r.changed).toBe(false);
  });
  it('two models give two groups', () => {
    addShot('a', 5, 'demo-a');
    addShot('b', 5, 'demo-b');
    expect(run().groups.map((g) => [g.shotIds, g.modelId])).toEqual([[['a'], 'demo-a'], [['b'], 'demo-b']]);
  });
  it('an already packed scene is unchanged', () => {
    addShot('a', 10, 'demo-a');
    addShot('b', 10, 'demo-a');
    expect(run().changed).toBe(false);
  });
  it('a real model stays unknown', () => {
    addShot('a', 5, 'seedance-2.0');
    addShot('b', 5, 'seedance-2.0');
    const r = run();
    expect(r.current).toMatchObject({ amount: null, confidence: 'unknown' });
    expect(r.packed).toMatchObject({ amount: null, confidence: 'unknown' });
  });
  it('an unknown scene is invalid_request', () => {
    expect(() => packPreview(engine, db as never, 'nope')).toThrow(/unknown scene/);
  });
});
