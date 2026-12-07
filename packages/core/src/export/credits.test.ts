// Deliverable manifest (V11-T03, 10 §7): ledger + usedBy labels, written atomically under deliverable/.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DeliverableManifestSchema } from '@kine/schema';
import { readCreditsLedger } from '../credits/ledger';
import { buildDeliverableManifest, writeCreditsMarkdown, writeDeliverableManifest } from './credits';

const DIR = resolve(__dirname, '../../../../migrations/project');
const SQL = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort().map((f) => readFileSync(resolve(DIR, f), 'utf8').replaceAll('--> statement-breakpoint', '')).join('\n');
let db: InstanceType<typeof Database>;
let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'kine-credits-'));
  db = new Database(':memory:');
  db.exec(SQL);
  db.exec(`
    INSERT INTO node (id,type,canvas,idem_key,state,created_at,updated_at) VALUES ('n1','shots','main','k','ready',1,1);
    INSERT INTO scene (id,order_key,folder_name) VALUES ('A','a0','S_A'),('B','a1','S_B');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('s1','A','a0','x1',4,'{}'),('s2','A','a1','x2',4,'{}'),('s3','B','a0','x3',4,'{}');
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n1','shot_video','s1'),('c2','n1','shot_video','s2'),('c3','n1','shot_video','s3');
    INSERT INTO take (id,card_id,number,kind,model_id,provider,request_json,status,created_at,deleted_at) VALUES
      ('t1','c1',1,'final','seedance','byteplus','{}','ready',1,NULL),
      ('t2','c2',2,'final','seedance','byteplus','{}','ready',1,NULL),
      ('t3','c3',1,'final','kling','kling','{}','ready',1,NULL),
      ('t4','c3',2,'final','kling','kling','{}','ready',1,1);
    INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a1','image','take','assets/ref.png','ready','imported',1);
    INSERT INTO credit_entry (id,kind,name,source,licence,ownership,cleared,created_at,updated_at) VALUES ('m1','music','Theme','Studio X',NULL,'third_party',1,1,1);
  `);
});
afterEach(() => {
  db.close();
  rmSync(root, { recursive: true, force: true });
});

describe('deliverable manifest', () => {
  it('lists every ledger entry once with usedBy for models; flags equal the ledger flags', () => {
    const m = buildDeliverableManifest(db as never, 'Film', 99);
    expect(DeliverableManifestSchema.parse(m)).toEqual(m);
    const ledger = readCreditsLedger(db as never);
    expect(m.flags).toEqual(ledger.flags);
    expect(m.entries).toHaveLength(ledger.entries.length);
    expect(m.entries.map((e) => [e.kind, e.name, e.usedBy])).toEqual([
      ['music', 'Theme', []],
      ['model', 'seedance', ['S001_SH01_T01', 'S001_SH02_T02']],
      ['model', 'kling', ['S002_SH01_T01']],
      ['asset', 'ref.png', []],
    ]);
    expect(m).toMatchObject({ version: 1, film: 'Film', writtenAt: 99 });
  });
  it('prints "not recorded" for a null licence and invents nothing', () => {
    const md = writeCreditsMarkdown(buildDeliverableManifest(db as never, 'Film', 1));
    expect(md).toContain('Theme');
    expect(md).toContain('licence: not recorded');
    expect(md).toContain('used by: S001_SH01_T01, S001_SH02_T02');
    expect(md).not.toMatch(/https?:/);
  });
  it('writes both files under deliverable/ atomically', () => {
    const m = buildDeliverableManifest(db as never, 'Film', 1);
    writeDeliverableManifest(root, m);
    expect(readdirSync(join(root, 'deliverable')).sort()).toEqual(['CREDITS.md', 'manifest.json']);
    expect(JSON.parse(readFileSync(join(root, 'deliverable/manifest.json'), 'utf8'))).toEqual(m);
    expect(readdirSync(join(root, 'tmp'))).toEqual([]);
  });
});
