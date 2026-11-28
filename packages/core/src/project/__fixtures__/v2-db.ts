// Test fixture: a project.db at schema v2 (migrations 0000 + 0001 only), seeded with one row in every table that
// references a rebuilt or touched table (S2-T05). Built in a temp dir; never touches a real project.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runMigrations } from '../../db/migrate';
import { openSqlite } from '../../db/sqlite';

export const REAL_PROJECT_MIGRATIONS = resolve(__dirname, '../../../../../migrations/project');

export type ScriptVariant = 'locked' | 'approved' | 'none';

export interface V2Options {
  /** locked: project.script_locked_version_id set; approved: null with an approved version; none: neither. */
  script: ScriptVariant;
  /** Script node position (default: moved off the old default). */
  scriptAt?: { x: number; y: number };
}

/** Tables whose rows must survive the migration, with their key columns. */
export const CHILD_TABLES: Record<string, string[]> = {
  card: ['id'],
  take: ['id'],
  attempt: ['id'],
  job: ['id'],
  shot: ['id'],
  shot_look: ['shot_id', 'subject_id'],
  scene_subject: ['scene_id', 'subject_id'],
  dialogue_line: ['id'],
};

/** Creates `<dir>/project.db` at v2 and returns its path; the handle is closed. */
export function buildV2Db(dir: string, opts: V2Options): string {
  const v2 = join(dir, 'migrations-v2');
  mkdirSync(join(v2, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };
  const cut = journal.entries.slice(0, 2);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v2, `${e.tag}.sql`));
  writeFileSync(join(v2, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));

  const file = join(dir, 'project.db');
  const db = openSqlite(file);
  runMigrations(db, v2);
  const at = opts.scriptAt ?? { x: 50, y: 60 };
  const locked = opts.script === 'locked' ? "'sv2'" : 'NULL';
  // locked variant: sv1 is approved, sv2 is only locked, so "locked before approved" is observable.
  const approved1 = opts.script === 'approved' || opts.script === 'locked' ? '5' : 'NULL';
  const approved2 = 'NULL';
  db.exec(`
    INSERT INTO project (id,name,slug,schema_version,script_locked_version_id,created_at,updated_at) VALUES ('p','n','n',2,NULL,1,1);
    INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES ('sv1',1,'pasted','script/v1.md','h1',1,${approved1});
    INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES ('sv2',2,'pasted','script/v2.md','h2',2,${approved2});
    UPDATE project SET script_locked_version_id = ${locked};

    INSERT INTO node (id,type,canvas,idem_key,state,approval,x,y,created_at,updated_at) VALUES
      ('n-style','style','root','style','ready','none',0,-560,1,1),
      ('n-script','script','root','script','ready','approved',${at.x},${at.y},1,1),
      ('n-scenes','scenes','root','scenes:sv1','ready','approved',600,0,1,1),
      ('n-sheet0','sheet','root','sheet:u1','ready','none',600,-560,1,1),
      ('n-sheet1','sheet','root','sheet:u2','ready','none',980,-560,1,1),
      ('n-sheet-moved','sheet','root','sheet:u3','ready','none',700,-100,1,1),
      ('n-shotsA','shots','root','shots:A','ready','none',1300,0,5000,5000),
      ('n-shotsB','shots','root','shots:B','ready','none',1300,260,6000,6000),
      ('n-shot1','shot','scene:A','shot:h1','ready','none',0,0,1,1),
      ('n-shot2','shot','scene:A','shot:h2','ready','none',360,0,1,1);

    INSERT INTO scene (id,order_key,folder_name,slugline,shots_node_id) VALUES
      ('A','a0','S001_a','INT. A','n-shotsA'),
      ('B','a1','S002_b','INT. B','n-shotsB'),
      ('C','a2','S003_c','INT. C',NULL);
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES
      ('h1','A','a0','SH01',5,'{}'), ('h2','A','a1','SH02',5,'{}');

    INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES
      ('as1','image','sheet','a/1.png','ready','generated',1),
      ('as2','image','sheet','a/2.png','ready','generated',1),
      ('as3','image','sheet','a/3.png','ready','generated',1);
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES
      ('u1','character','One','one','n-sheet0'),
      ('u2','character','Two','two','n-sheet1'),
      ('u3','character','Three','three','n-sheet-moved');
    INSERT INTO look (id,subject_id,name,slug,locked_sheet_asset_id) VALUES
      ('look-1','u1','plain','plain',NULL),
      ('look-3','u1','third','third','as3'),
      ('look-2','u1','second','second','as2'),
      ('look-4','u2','only','only',NULL),
      ('look-5','u3','c','c','as1');
    INSERT INTO scene_subject (scene_id,subject_id) VALUES ('A','u1'),('A','u2'),('C','u3');
    INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('h1','u1','look-2');
    INSERT INTO dialogue_line (id,scene_id,shot_id,speaker_subject_id,order_key,text) VALUES ('d1','A','h1','u1','a0','Hi');

    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c1','n-shot1','shot_video','h1'), ('c2','n-shot2','shot_video','h2');
    INSERT INTO card (id,node_id,kind,look_id) VALUES ('c-sheet','n-sheet0','sheet','look-1');
    INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t1','c1',1,'draft','{}','ready',1);
    INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('at1','t1',1,'user','ready',1);
    INSERT INTO job (id,attempt_id,provider,model_id,idem_key,mode,submit_started_at) VALUES ('j1','at1','byteplus','m','jk','async',1);
  `);
  db.close();
  return file;
}
