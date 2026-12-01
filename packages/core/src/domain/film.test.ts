// Film (W27): rows derived from selected takes, and the node-first ensure of the Film and Video editor nodes (A-10, m6).
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProjectTx } from '../project/hooks';
import { ensurePipelineEndNodes, filmRows } from './film';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');

let db: InstanceType<typeof Database>;
let emitted: { type: string; entityId?: string }[];
const tx = (): ProjectTx => ({ sqlite: db }) as unknown as ProjectTx;
const ctx = () => ({ now: 5, emit: (i: { type: string; entityId?: string }[]) => void emitted.push(...i) });
const count = (type: string): number => (db.prepare('SELECT COUNT(*) AS n FROM node WHERE type = ?').get(type) as { n: number }).n;

beforeEach(() => {
  db = new Database(':memory:');
  db.exec(SQL);
  emitted = [];
});
afterEach(() => db.close());

describe('ensurePipelineEndNodes', () => {
  it('adds nothing while the project has no Shots node', () => {
    ensurePipelineEndNodes(tx(), ctx());
    expect(count('film') + count('editor')).toBe(0);
    expect(emitted).toEqual([]);
  });

  it('adds exactly one Film and one Video editor node at the W8 columns, ready, and none on a repeat', () => {
    db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','root','shots:s1','ready','none',1,1)").run();
    ensurePipelineEndNodes(tx(), ctx());
    ensurePipelineEndNodes(tx(), ctx());
    expect(db.prepare("SELECT type, idem_key, state, x, y FROM node WHERE type IN ('film','editor') ORDER BY type").all()).toEqual([
      { type: 'editor', idem_key: 'editor:root', state: 'ready', x: 3108, y: 0 },
      { type: 'film', idem_key: 'film:root', state: 'ready', x: 2568, y: 0 },
    ]);
    expect(emitted.map((e) => e.type)).toEqual(['node.upserted', 'node.upserted']);
  });
});

describe('filmRows', () => {
  const seed = (): void => {
    const ins = (sql: string, ...a: unknown[]): void => void db.prepare(sql).run(...a);
    ins("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','root','k1','ready','none',1,1)");
    ins("INSERT INTO scene (id,order_key,folder_name,slugline,summary,approved_at,shots_node_id) VALUES ('sc2','b','S02','Two','',1,'n1')");
    ins("INSERT INTO scene (id,order_key,folder_name,slugline,summary,approved_at,shots_node_id) VALUES ('sc1','a','S01','One','',1,'n1')");
    for (const [shot, scene, key, dur] of [['h2', 'sc1', 'a1', 6], ['h1', 'sc1', 'a0', 4], ['h3', 'sc2', 'a0', 5]] as const) {
      ins('INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES (?,?,?,?,?,\'{}\')', shot, scene, key, shot, dur);
      ins("INSERT INTO card (id,node_id,kind,shot_id,take_count) VALUES (?,'n1','shot_video',?,1)", `c-${shot}`, shot);
    }
  };
  const take = (id: string, card: string, asset: string | null): void => {
    db.prepare("INSERT INTO take (id,card_id,number,variant_index,kind,model_id,provider,request_json,status,output_asset_id,created_at) VALUES (?,?,1,0,'standard','m','p','{}','ready',?,1)").run(id, card, asset);
  };
  const select = (card: string, takeId: string): void => void db.prepare('UPDATE card SET selected_take_id = ? WHERE id = ?').run(takeId, card);

  it('lists scene then shot order, selected takes only, with a gap row for a scene without any', () => {
    seed();
    take('t1', 'c-h1', 'a-h1');
    take('t2', 'c-h2', 'a-h2');
    take('t3', 'c-h3', 'a-h3'); // not selected
    select('c-h1', 't1');
    select('c-h2', 't2');
    const rows = filmRows(db as never);
    expect(rows.map((r) => [r.sceneId, r.clips.map((c) => c.shotId), r.seconds])).toEqual([['sc1', ['h1', 'h2'], 10], ['sc2', [], 0]]);
    expect(rows[0]!.clips.map((c) => c.assetId)).toEqual(['a-h1', 'a-h2']);
  });

  it('changes only when a selected take changes', () => {
    seed();
    take('t1', 'c-h1', 'a-h1');
    take('t3', 'c-h3', 'a-h3');
    select('c-h1', 't1');
    const before = JSON.stringify(filmRows(db as never));
    db.prepare("UPDATE shot SET prompt_override = 'x' WHERE id = 'h1'").run();
    expect(JSON.stringify(filmRows(db as never))).toBe(before);
    select('c-h3', 't3');
    expect(JSON.stringify(filmRows(db as never))).not.toBe(before);
  });
});
