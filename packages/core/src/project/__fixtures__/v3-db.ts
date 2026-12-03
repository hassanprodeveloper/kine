// Test fixture: a project.db at schema v3 (migrations 0000-0002), one row in every table that references `card`
// or its children (S5-T02). Built in a temp dir; never touches a real project.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runMigrations } from '../../db/migrate';
import { openSqlite } from '../../db/sqlite';
import { REAL_PROJECT_MIGRATIONS } from './v2-db';

export { REAL_PROJECT_MIGRATIONS };

/** Tables whose rows must survive the card rebuild, with their key columns. */
export const V3_TABLES: Record<string, string[]> = {
  card: ['id'],
  take: ['id'],
  attempt: ['id'],
  job: ['id'],
  shot: ['id'],
  shot_look: ['shot_id', 'subject_id'],
  node: ['id'],
};

/** Creates `<dir>/project.db` at v3 and returns its path; the handle is closed. */
export function buildV3Db(dir: string): string {
  const v3 = join(dir, 'migrations-v3');
  mkdirSync(join(v3, 'meta'), { recursive: true });
  const journal = JSON.parse(readFileSync(join(REAL_PROJECT_MIGRATIONS, 'meta', '_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };
  const cut = journal.entries.slice(0, 3);
  for (const e of cut) copyFileSync(join(REAL_PROJECT_MIGRATIONS, `${e.tag}.sql`), join(v3, `${e.tag}.sql`));
  writeFileSync(join(v3, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: cut }));

  const file = join(dir, 'project.db');
  const db = openSqlite(file);
  runMigrations(db, v3);
  db.exec(`
    INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','n','n',3,1,1);
    INSERT INTO node (id,type,canvas,idem_key,state,approval,x,y,created_at,updated_at) VALUES
      ('n-sheet','sheet','root','sheet:u1','ready','none',0,0,1,1),
      ('n-shots','shots','root','shots:A','ready','none',0,0,1,1);
    INSERT INTO scene (id,order_key,folder_name,slugline,shots_node_id) VALUES ('A','a0','S001_a','INT. A','n-shots');
    INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','A','a0','SH01',5,'{}');
    INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u1','character','One','one','n-sheet');
    INSERT INTO look (id,subject_id,name,slug) VALUES ('look-1','u1','plain','plain');
    INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('h1','u1','look-1');
    INSERT INTO card (id,node_id,kind,look_id) VALUES ('c-sheet','n-sheet','sheet','look-1');
    INSERT INTO card (id,node_id,kind,shot_id) VALUES ('c-ks','n-shots','keyframe_start','h1'), ('c-ke','n-shots','keyframe_end','h1'), ('c-sv','n-shots','shot_video','h1');
    INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t1','c-sv',1,'draft','{}','ready',1), ('t2','c-sheet',1,'final','{}','ready',2);
    INSERT INTO attempt (id,take_id,number,trigger,state,created_at) VALUES ('at1','t1',1,'user','ready',1);
    INSERT INTO job (id,attempt_id,provider,model_id,idem_key,mode,submit_started_at) VALUES ('j1','at1','byteplus','m','jk','async',1);
  `);
  db.close();
  return file;
}
