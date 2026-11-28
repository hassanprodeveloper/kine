// `shotsCards` contributor (S2-T04a, W22): shot cards grouped under their scene's Shots node, in shot `order_key` order.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { snapshotSectionSchemas } from '@kine/schema';
import { runMigrations } from '../../db/migrate';
import { openSqlite, type SqliteDb } from '../../db/sqlite';
import type { ProjectDb } from '../../project/db';
import { contributor as shotsCards } from './shots-cards';

let dir: string;
let sqlite: SqliteDb;
let db: ProjectDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-snap-shots-'));
  sqlite = openSqlite(join(dir, 'project.db'));
  runMigrations(sqlite, resolve(__dirname, '../../../../../migrations/project'));
  db = { sqlite } as unknown as ProjectDb;
});
afterEach(() => {
  sqlite.close();
  rmSync(dir, { recursive: true, force: true });
});

const node = (id: string, type: string, canvas: string) =>
  `INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('${id}','${type}','${canvas}','${type}:${id}','ready','none',1,1);`;
const scene = (id: string, order: string, shotsNodeId: string | null) =>
  `INSERT INTO scene (id,order_key,folder_name,shots_node_id) VALUES ('${id}','${order}','${id}',${shotsNodeId === null ? 'NULL' : `'${shotsNodeId}'`});`;
const shot = (id: string, sceneId: string, order: string) =>
  `INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('${id}','${sceneId}','${order}','${id}',5,'{}');`;
const card = (id: string, nodeId: string, shotId: string, deletedAt: number | null = null) =>
  `INSERT INTO card (id,node_id,kind,shot_id,deleted_at) VALUES ('${id}','${nodeId}','shot_video','${shotId}',${deletedAt ?? 'NULL'});`;

const read = () => snapshotSectionSchemas['shotsCards']!.parse(shotsCards.read(db)) as Record<string, string[]>;

describe('shotsCards snapshot contributor (W22)', () => {
  it('has a registered section schema and is empty on a new project', () => {
    expect(shotsCards.key).toBe('shotsCards');
    expect(snapshotSectionSchemas['shotsCards']).toBeDefined();
    expect(read()).toEqual({});
  });

  it('groups cards on legacy shot nodes and on the Shots node under the right Shots node, in shot order_key order', () => {
    sqlite.exec([
      node('sn1', 'shots', 'root'), node('sn2', 'shots', 'root'),
      scene('sc1', 'a', 'sn1'), scene('sc2', 'b', 'sn2'),
      // scene 1: shots inserted out of order; c1 sits on a legacy `shot` node of canvas `scene:sc1`, c2 and c3 on the Shots node.
      shot('h3', 'sc1', 'c'), shot('h1', 'sc1', 'a'), shot('h2', 'sc1', 'b'),
      node('legacy1', 'shots', 'scene:sc1'),
      card('c3', 'sn1', 'h3'), card('c1', 'legacy1', 'h1'), card('c2', 'sn1', 'h2'),
      // scene 2: one card on a legacy shot node.
      shot('h4', 'sc2', 'a'), node('legacy2', 'shots', 'scene:sc2'), card('c4', 'legacy2', 'h4'),
    ].join('\n'));
    expect(read()).toEqual({ sn1: ['c1', 'c2', 'c3'], sn2: ['c4'] });
  });

  it('gives a scene without a Shots node no entry, an empty Shots node an empty list, and leaves deleted and sheet cards out', () => {
    sqlite.exec([
      node('sn1', 'shots', 'root'),
      scene('sc1', 'a', 'sn1'), scene('sc0', 'b', null),
      shot('h0', 'sc0', 'a'), node('legacy0', 'shots', 'scene:sc0'), card('c0', 'legacy0', 'h0'),
      shot('h1', 'sc1', 'a'), card('gone', 'sn1', 'h1', 5),
      `INSERT INTO card (id,node_id,kind) VALUES ('sheet','sn1','sheet');`,
    ].join('\n'));
    expect(read()).toEqual({ sn1: [] });
  });
});
