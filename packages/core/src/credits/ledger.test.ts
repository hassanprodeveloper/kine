// readCreditsLedger (V12-T06): derived rows, replacement by stored rows, flags.
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CreditsLedgerSchema } from '@kine/schema';
import { RED_LINES } from './red-lines';
import { readCreditsLedger } from './ledger';
import type { SqliteDb } from '../db/sqlite';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
const read = () => CreditsLedgerSchema.parse(readCreditsLedger(db as unknown as SqliteDb));

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  db.exec(`INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','take','assets/logo.png','ready','imported',1), ('a2','image','take','g.png','ready','generated',1);`);
  const take = db.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,created_at,deleted_at) VALUES (?,?,?,0,'draft',?,?,'{}','ready',1,?)");
  db.pragma('foreign_keys = OFF');
  take.run('t1', 'c', 1, 'm-one', 'prov', null);
  take.run('t2', 'c', 2, 'm-one', 'prov', null);
  take.run('t3', 'c', 3, 'm-two', 'prov', null);
  take.run('t4', 'c', 4, 'm-gone', 'prov', 5);
});
afterEach(() => db.close());

describe('readCreditsLedger', () => {
  it('derives one row per model and per imported asset; fills no licence', () => {
    const l = read();
    expect(l.entries.map((e) => e.key)).toEqual(['model:prov/m-one', 'model:prov/m-two', 'asset:a1']);
    expect(l.entries.every((e) => !e.stored && e.id === null && e.licence === null)).toBe(true);
    expect(l.entries[0]).toMatchObject({ kind: 'model', ownership: 'generated', name: 'm-one' });
    expect(l.entries[2]).toMatchObject({ kind: 'asset', ownership: 'user_owned' });
  });
  it('a stored row replaces its derived duplicate; flags appear and clear', () => {
    const put = (licence: string | null, cleared: number) =>
      db.prepare("INSERT OR REPLACE INTO credit_entry (id,kind,name,licence,ownership,model_id,cleared,created_at,updated_at) VALUES ('e1','model','m-one',?,'generated','m-one',?,1,1)").run(licence, cleared);
    put(null, 0);
    let l = read();
    expect(l.entries.filter((e) => e.name === 'm-one')).toHaveLength(1);
    expect(l.entries[0]).toMatchObject({ stored: true, id: 'e1' });
    expect(l.flags.filter((f) => f.key === l.entries[0]!.key).map((f) => f.code)).toEqual(['licence_missing', 'not_cleared']);
    put('my licence', 1);
    l = read();
    expect(l.flags.filter((f) => f.key === l.entries[0]!.key)).toEqual([]);
    expect(l.flags.filter((f) => f.code === 'user_owned').map((f) => f.key)).toEqual(['asset:a1']);
  });
  it('red lines are three fixed sentences', () => {
    expect(RED_LINES).toHaveLength(3);
  });
});
