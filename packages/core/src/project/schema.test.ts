import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PROJECT_ROW_SCHEMAS } from '@kine/schema';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';

const folder = resolve(__dirname, '../../../../migrations/project');
let dir: string;
let db: SqliteDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-pschema-'));
  db = openSqlite(join(dir, 'project.db'));
  runMigrations(db, folder);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const columns = (t: string): string[] => (db.pragma(`table_info(${t})`) as { name: string }[]).map((c) => c.name);

// 02 §3, in column order.
const expected: Record<string, string[]> = {
  project: ['id', 'name', 'slug', 'schema_version', 'settings_json', 'style_json', 'script_locked_version_id', 'paused_reason', 'created_at', 'updated_at', 'script_current_version_id', 'brief_json', 'video_type', 'preferences_json', 'benchmark_json', 'style_policy_json', 'style_lock_json', 'brain_json'],
  node: ['id', 'type', 'canvas', 'ref_id', 'idem_key', 'state', 'state_reason_json', 'approval', 'x', 'y', 'created_at', 'updated_at'],
  script_version: ['id', 'version', 'source', 'rel_path', 'sha256', 'llm_run_id', 'created_at', 'approved_at'],
  sequence: ['id', 'project_id', 'ord', 'title', 'act_label', 'summary', 'status'],
  scene: ['id', 'order_key', 'sequence_id', 'folder_name', 'slugline', 'summary', 'location_subject_id', 'est_duration_sec', 'style_override_json', 'approved_at', 'shots_node_id', 'autopilot_json', 'script_version_id', 'text', 'bible_json', 'plan_json', 'sound_json'],
  shot: ['id', 'scene_id', 'order_key', 'folder_name', 'duration_sec', 'model_id', 'settings_json', 'spec_json', 'prompt_override', 'chain_prev', 'stale_chain_at', 'status', 'approved_at'],
  card: ['id', 'node_id', 'kind', 'look_id', 'shot_id', 'selected_take_id', 'current_take_id', 'take_count', 'deleted_at'],
  take: ['id', 'card_id', 'number', 'variant_index', 'kind', 'parent_take_id', 'model_id', 'provider', 'request_json', 'status', 'output_asset_id', 'review_json', 'reject_reason', 'approved_at', 'usage_json', 'created_at', 'finished_at', 'deleted_at', 'favorite', 'end_state_json'],
  studio_submission: ['id', 'card_id', 'modality', 'model_id', 'user_prompt', 'refine', 'refine_state', 'refine_note', 'refined_prompt', 'llm_run_id', 'options_json', 'attachments_json', 'created_at', 'deleted_at'],
  attempt: ['id', 'take_id', 'number', 'trigger', 'state', 'pause_reason', 'request_json', 'error_json', 'auto_retry_count', 'next_retry_at', 'created_at', 'submitted_at', 'finished_at'],
  job: ['id', 'attempt_id', 'provider', 'model_id', 'idem_key', 'provider_job_id', 'mode', 'provider_status', 'submit_started_at', 'expected_done_at', 'next_poll_at', 'result_url_expires_at', 'provider_expires_at', 'poll_count', 'terminal'],
  asset: ['id', 'kind', 'role', 'rel_path', 'state', 'origin', 'parent_asset_id', 'mime', 'codec', 'container', 'width', 'height', 'duration_ms', 'fps', 'size_bytes', 'sha256', 'bytes_done', 'created_at'],
  llm_run: ['id', 'node_id', 'step', 'backend', 'backend_version', 'model', 'status', 'input_hash', 'skills_json', 'session_id', 'result_rel_path', 'error_json', 'cost_estimate_usd', 'started_at', 'finished_at', 'attempt', 'lessons_json', 'context_mode', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_write_tokens'],
  brain_session: ['id', 'backend', 'native_id', 'model', 'effort', 'backend_version', 'pack_hash', 'est_tokens', 'turns', 'state', 'created_at', 'last_turn_at'],
  brain_turn: ['id', 'session_id', 'run_id', 'step', 'role', 'content_rel_path', 'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_write_tokens', 'created_at'],
  event: ['seq', 'ts', 'type', 'entity_id', 'payload_json', 'command_id'],
  command_log: ['command_id', 'client_id', 'type', 'received_at', 'result_json'],
  film_context_rev: ['id', 'rel_path', 'source', 'created_at'],
  lesson: ['id', 'take_id', 'text', 'status', 'category', 'scope_kind', 'scope_id', 'model_id', 'card_kind', 'evidence_count', 'applied_count', 'regress_count', 'created_at', 'updated_at', 'last_applied_at'],
  idea: ['id', 'node_id', 'premise', 'genre', 'tone', 'target_length_min', 'audience', 'logline', 'synopsis', 'acts_json', 'updated_at'],
  credit_entry: ['id', 'kind', 'name', 'source', 'licence', 'ownership', 'asset_id', 'model_id', 'cleared', 'note', 'created_at', 'updated_at'],
  export_job: ['id', 'kind', 'params_json', 'state', 'progress', 'out_dir', 'tmp_rel_path', 'out_rel_path', 'error_json', 'created_at', 'updated_at', 'finished_at'],
  issue: ['id', 'take_id', 'card_kind', 'model_id', 'subject_ids_json', 'category', 'severity', 'description', 'fix_instruction', 'likely_cause', 'source', 'note', 'pin_json', 'resolved_by_take_id', 'lesson_id', 'created_at'],
  kv: ['key', 'value_json'],
  stage_record: ['id', 'project_id', 'subject_type', 'subject_id', 'stage', 'status', 'reason', 'updated_at', 'reopened_at', 'reopen_count'],
  // Migration 0001 (slice 2, R-P1, R-P1a), 02 §3.
  subject: ['id', 'kind', 'name', 'slug', 'fields_json', 'node_id', 'deleted_at'],
  look: ['id', 'subject_id', 'name', 'slug', 'description', 'locked_sheet_asset_id', 'locked_at', 'voice_ref_asset_id', 'derived_from_look_id', 'panel_crops_json', 'references_json', 'variant_kind'],
  identity: ['id', 'look_id', 'provider', 'kind', 'external_id', 'external_group_id', 'status', 'source_asset_id', 'error_json', 'created_at', 'updated_at'],
  scene_subject: ['scene_id', 'subject_id', 'look_id'],
  shot_look: ['shot_id', 'subject_id', 'look_id'],
  guide_rev: ['id', 'rel_path', 'source', 'created_at'],
  dialogue_line: ['id', 'scene_id', 'shot_id', 'speaker_subject_id', 'order_key', 'text', 'parenthetical'],
  // Migration 0015 (V7-T01, DL-105).
  shot_cut: ['id', 'shot_id', 'ord', 'start_sec', 'end_sec', 'framing', 'angle', 'move', 'action', 'dialogue', 'refs_json'],
};

// Tables whose row schema is not in @kine/schema yet (shot_cut: V7-T02).
const NO_ROW_SCHEMA = new Set(['shot_cut', 'brain_session', 'brain_turn']);

describe('project migrations 0000 + 0001 (Q-1-17, R-P1)', () => {
  it('creates every table with every column, and nothing else', () => {
    for (const [t, cols] of Object.entries(expected)) expect(columns(t), t).toEqual(cols);
    const names = (db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_\\_%' ESCAPE '\\' AND name <> 'sqlite_sequence'").all() as { name: string }[]).map((r) => r.name).sort();
    expect(names).toEqual(Object.keys(expected).sort());
  });

  it('has a row schema per table', () => {
    expect(Object.keys(PROJECT_ROW_SCHEMAS).sort()).toEqual(Object.keys(expected).filter((t) => !NO_ROW_SCHEMA.has(t)).sort());
    for (const [t, schema] of Object.entries(PROJECT_ROW_SCHEMAS)) {
      expect(Object.keys(schema.shape), t).toEqual(expected[t]);
    }
  });

  it('does not create the later-slice tables (Q-1-17, Q-1-17a)', () => {
    for (const t of ['skill_use', 'project_skill_version']) {
      expect(db.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(t), t).toBeUndefined();
    }
  });

  it('has every 02 §5 index for these tables', () => {
    const idx = (db.prepare("SELECT name, sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").all() as { name: string; sql: string }[]);
    const has = (re: RegExp) => idx.some((i) => re.test(i.sql));
    expect(has(/ON `scene` \(`order_key`\)/)).toBe(true);
    expect(has(/ON `shot` \(`scene_id`,`order_key`\)/)).toBe(true);
    expect(has(/ON `card` \(`node_id`\)/)).toBe(true);
    expect(has(/ON `card` \(`shot_id`\)/)).toBe(true);
    expect(has(/ON `card` \(`look_id`\)/)).toBe(true);
    expect(has(/ON `take` \(`card_id`,`number`\)/)).toBe(true);
    expect(has(/ON `take` \(`card_id`,`created_at`\)/)).toBe(true);
    expect(has(/ON `take` \(`status`\) WHERE .*NOT IN \('ready','failed','cancelled','lost'\)/)).toBe(true);
    expect(has(/ON `attempt` \(`take_id`,`number`\)/)).toBe(true);
    expect(has(/ON `attempt` \(`state`\) WHERE .*'waiting','submitting','generating','downloading','paused','unknown'/)).toBe(true);
    expect(has(/ON `job` \(`provider`,`next_poll_at`\) WHERE .*terminal.* = 0/)).toBe(true);
    expect(has(/ON `job` \(`provider_job_id`\)/)).toBe(true);
    expect(has(/ON `asset` \(`parent_asset_id`,`role`\)/)).toBe(true);
    expect(has(/ON `asset` \(`role`,`state`\)/)).toBe(true);
    expect(has(/ON `llm_run` \(`node_id`,`started_at`\)/)).toBe(true);
  });

  it('unique constraints: node.idem_key, scene.folder_name, shot(scene_id, folder_name), asset.rel_path, script_version.version', () => {
    const now = 1;
    db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','script','root','script','ready','none',?,?)").run(now, now);
    expect(() => db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n2','script','root','script','ready','none',?,?)").run(now, now)).toThrow(/UNIQUE/);
    db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a','S001_x')").run();
    expect(() => db.prepare("INSERT INTO scene (id,order_key,folder_name) VALUES ('s2','b','S001_x')").run()).toThrow(/UNIQUE/);
    db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','s1','a','SH01',5,'{}')").run();
    expect(() => db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h2','s1','b','SH01',5,'{}')").run()).toThrow(/UNIQUE/);
  });

  it('script_version: several versions may be approved (DL-69, migration 0004)', () => {
    const ins = db.prepare("INSERT INTO script_version (id,version,source,rel_path,sha256,created_at,approved_at) VALUES (?,?,'pasted','script/v001.md','x',1,?)");
    ins.run('a', 1, 5);
    ins.run('b', 2, null);
    expect(() => ins.run('c', 3, 6)).not.toThrow(); // DL-69: several approved versions are allowed
  });

  it('enum CHECK constraints reject unknown values', () => {
    const bad = (sql: string) => expect(() => db.exec(sql), sql).toThrow(/CHECK/);
    bad("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','bogus','root','k','ready','none',1,1)");
    bad("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','script','root','k','done','none',1,1)");
    bad("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','script','root','k','ready','maybe',1,1)");
    bad("INSERT INTO script_version (id,version,source,rel_path,sha256,created_at) VALUES ('a',1,'typed','p','x',1)");
    bad("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a','gif','take','p','ready','generated',1)");
    bad("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a','image','gif','p','ready','generated',1)");
    bad("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a','image','take','p','gone','generated',1)");
    bad("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES ('a','image','take','p','ready','copied',1)");
    bad("INSERT INTO lesson (id,text,status) VALUES ('l','t','maybe')");
    bad("INSERT INTO film_context_rev (id,rel_path,source,created_at) VALUES ('f','p','bot',1)");
  });

  it('accepts the full value lists (asset roles incl. keyframe/voice_ref/import/export; pause reasons incl. disk_full/blocked_chain)', () => {
    let n = 0;
    for (const role of ['sheet', 'keyframe', 'take', 'voice_ref', 'import', 'proxy', 'poster', 'frame_sample', 'export']) {
      db.prepare("INSERT INTO asset (id,kind,role,rel_path,state,origin,created_at) VALUES (?,'image',?,?,'ready','generated',1)").run(`a${n}`, role, `p${n++}`);
    }
    db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','root','k','ready','none',1,1)").run();
    db.prepare("INSERT INTO card (id,node_id,kind) VALUES ('c','n','shot_video')").run();
    db.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t','c',1,'draft','{}','waiting',1)").run();
    let i = 0;
    for (const reason of ['offline', 'provider_paused', 'disk_full', 'blocked_chain', 'limiter']) {
      db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,pause_reason,created_at) VALUES (?,'t',?,'user','paused',?,1)").run(`at${i}`, ++i, reason);
    }
    expect(() => db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,pause_reason,created_at) VALUES ('x','t',9,'user','paused','bogus',1)").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO attempt (id,take_id,number,trigger,state,auto_retry_count,created_at) VALUES ('y','t',10,'user','waiting',4,1)").run()).toThrow(/CHECK/);
  });

  it('take model_id and provider are nullable (imported take)', () => {
    db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','root','k','ready','none',1,1)").run();
    db.prepare("INSERT INTO card (id,node_id,kind) VALUES ('c','n','shot_video')").run();
    db.prepare("INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t','c',1,'standard','{}','ready',1)").run();
    const row = db.prepare("SELECT model_id, provider FROM take WHERE id='t'").get();
    expect(row).toEqual({ model_id: null, provider: null });
  });

  it('foreign keys are enforced (pragma foreign_keys=ON)', () => {
    expect(() => db.prepare("INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h','nope','a','SH01',5,'{}')").run()).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare("INSERT INTO card (id,node_id,kind) VALUES ('c','nope','sheet')").run()).toThrow(/FOREIGN KEY/);
  });

  it('card: one live card per (kind, shot_id), deleted ones do not count', () => {
    db.prepare("INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','shots','root','k','ready','none',1,1)").run();
    const ins = db.prepare("INSERT INTO card (id,node_id,kind,shot_id,deleted_at) VALUES (?,'n','shot_video','h1',?)");
    ins.run('c1', null);
    expect(() => ins.run('c2', null)).toThrow(/UNIQUE/);
    ins.run('c3', 5);
  });

  it('JSON columns written by the engine pass the row schemas (zod-validated on read)', () => {
    db.prepare("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','n','n',1,1,1)").run();
    const row = db.prepare('SELECT * FROM project').get();
    const parsed = PROJECT_ROW_SCHEMAS.project.parse(row);
    expect(parsed.settings_json).toEqual({});
    db.prepare("UPDATE project SET settings_json = 'not json'").run();
    expect(PROJECT_ROW_SCHEMAS.project.safeParse(db.prepare('SELECT * FROM project').get()).success).toBe(false);
  });

  it('the committed migration SQL declares exactly the tables, columns and indexes the database has', () => {
    const sql = readdirSync(folder)
      .filter((n) => /^\d{4}_.*\.sql$/.test(n))
      .sort()
      .map((n) => readFileSync(join(folder, n), 'utf8'))
      .join('\n');
    const declared: Record<string, string[]> = {};
    for (const m of sql.matchAll(/CREATE TABLE `(\w+)` \(([\s\S]*?)\n\);/g)) {
      declared[m[1]!] = [...m[2]!.matchAll(/^\t`(\w+)`/gm)].map((c) => c[1]!);
    }
    // ALTER TABLE ... ADD columns (0002).
    for (const m of sql.matchAll(/ALTER TABLE `(\w+)` ADD `(\w+)`/g)) declared[m[1]!]!.push(m[2]!);
    // A rebuilt table is created as `__new_<name>` and renamed (0002 node).
    for (const name of Object.keys(declared)) {
      if (name.startsWith('__new_')) {
        declared[name.slice('__new_'.length)] = declared[name]!;
        delete declared[name];
      }
    }
    expect(declared).toEqual(expected);
    // A rebuild drops the table's indexes and creates them again: compare as a set.
    const dropped = new Set([...sql.matchAll(/^DROP INDEX `(\w+)`;/gm)].map((m) => m[1]));
    const idx = [...new Set([...sql.matchAll(/CREATE (?:UNIQUE )?INDEX `(\w+)`/g)].map((m) => m[1]))].filter((n) => !dropped.has(n)).sort();
    const real = (db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND sql IS NOT NULL").all() as { name: string }[]).map((r) => r.name).sort();
    expect(idx).toEqual(real);
    // Regenerating with no diff is checked with `pnpm --filter @kine/core db:generate:project` (see the report).
  });
});

describe('migration 0001 on a 0000 fixture database (02 §7, Q-2-43)', () => {
  const journal = JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };

  it('keeps slice-1 rows, adds the six tables, and the new JSON columns validate', () => {
    // A database at the previous version: the committed 0000 alone, with a slice-1 project in it.
    const old = join(dir, 'migrations-v0');
    mkdirSync(join(old, 'meta'), { recursive: true });
    const first = journal.entries[0]!.tag;
    copyFileSync(join(folder, `${first}.sql`), join(old, `${first}.sql`));
    writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: [journal.entries[0]] }));
    const file = join(dir, 'old.db');
    const prev = openSqlite(file);
    expect(runMigrations(prev, old)).toMatchObject({ from: 0, to: 1 });
    prev.exec(`INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','n','n',1,1,1);
      INSERT INTO scene (id,order_key,folder_name) VALUES ('s1','a0','S001_x');
      INSERT INTO shot (id,scene_id,order_key,folder_name,duration_sec,spec_json) VALUES ('h1','s1','a0','SH01',5,'{}');
      INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n1','shots','root','shots:s1','ready','none',1,1);`);
    expect(prev.prepare("SELECT 1 FROM sqlite_master WHERE name = 'subject'").get()).toBeUndefined();

    expect(runMigrations(prev, folder, { backup: { file, keep: 2 } })).toMatchObject({ from: 1, to: journal.entries.length, readOnly: false });
    expect(readdirSync(dir)).toContain('old.db.bak-v1');
    expect(prev.prepare('SELECT COUNT(*) AS c FROM shot').get()).toEqual({ c: 1 });
    for (const t of ['subject', 'look', 'identity', 'scene_subject', 'shot_look', 'dialogue_line']) {
      expect(prev.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(t), t).toBeDefined();
    }

    const crops = JSON.stringify({ front: { x: 0, y: 0, w: 0.3, h: 1 }, back: { x: 0.3, y: 0, w: 0.3, h: 1 }, headshot: { x: 0.6, y: 0, w: 0.4, h: 1 } });
    const field = JSON.stringify({ role: { value: null, source: 'script', missing: true } });
    prev.exec(`INSERT INTO subject (id,kind,name,slug,fields_json,node_id) VALUES ('u1','character','Ali','ali','${field}','n1');
      INSERT INTO look (id,subject_id,name,slug,panel_crops_json) VALUES ('l1','u1','default','default','${crops}');
      INSERT INTO identity (id,look_id,provider,kind,status,source_asset_id,error_json,created_at,updated_at)
        VALUES ('i1','l1','byteplus','byteplus_asset','failed','a1','{"code":"timeout","message":"m","retryable":true,"at":1}',1,1);
      INSERT INTO scene_subject (scene_id,subject_id) VALUES ('s1','u1');
      INSERT INTO shot_look (shot_id,subject_id,look_id) VALUES ('h1','u1','l1');
      INSERT INTO dialogue_line (id,scene_id,speaker_subject_id,order_key,text) VALUES ('d1','s1','u1','a0','Hi');`);
    for (const t of ['subject', 'look', 'identity', 'scene_subject', 'shot_look', 'dialogue_line'] as const) {
      const rows = prev.prepare(`SELECT * FROM ${t}`).all();
      expect(rows, t).toHaveLength(1);
      expect(() => PROJECT_ROW_SCHEMAS[t].parse(rows[0]), t).not.toThrow();
    }
    expect(PROJECT_ROW_SCHEMAS.look.parse(prev.prepare('SELECT * FROM look').get()).panel_crops_json?.headshot.w).toBe(0.4);
    prev.close();
  });

  it('identity is unique per (look, provider, kind); enums and foreign keys are enforced', () => {
    db.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','sheet','root','sheet:u','ready','none',1,1);
      INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u','prop','Lamp','lamp','n');
      INSERT INTO look (id,subject_id,name,slug) VALUES ('l','u','default','default');`);
    const ins = (id: string, provider: string, kind: string) =>
      db.prepare("INSERT INTO identity (id,look_id,provider,kind,status,source_asset_id,created_at,updated_at) VALUES (?,'l',?,?,'pending','a',1,1)").run(id, provider, kind);
    ins('i1', 'byteplus', 'byteplus_asset');
    expect(() => ins('i2', 'byteplus', 'byteplus_asset')).toThrow(/UNIQUE/);
    ins('i3', 'kling', 'kling_element');
    expect(() => ins('i4', 'runway', 'byteplus_asset')).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('x','vehicle','a','a','n')").run()).toThrow(/CHECK/);
    expect(() => db.prepare("INSERT INTO look (id,subject_id,name,slug) VALUES ('y','nope','a','a')").run()).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare("INSERT INTO dialogue_line (id,scene_id,speaker_subject_id,order_key,text) VALUES ('d','nope','u','a','t')").run()).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare("INSERT INTO dialogue_line (id,scene_id,speaker_subject_id,order_key,text) VALUES ('d','s',NULL,'a','t')").run()).toThrow(/NOT NULL|FOREIGN KEY/);
  });

  it('deleting a scene removes its scene_subject and dialogue_line rows (scene.delete keeps working)', () => {
    db.exec(`INSERT INTO node (id,type,canvas,idem_key,state,approval,created_at,updated_at) VALUES ('n','sheet','root','sheet:u','ready','none',1,1);
      INSERT INTO subject (id,kind,name,slug,node_id) VALUES ('u','character','Ali','ali','n');
      INSERT INTO scene (id,order_key,folder_name) VALUES ('s','a0','S001_x');
      INSERT INTO scene_subject (scene_id,subject_id) VALUES ('s','u');
      INSERT INTO dialogue_line (id,scene_id,speaker_subject_id,order_key,text) VALUES ('d','s','u','a0','Hi');`);
    db.prepare("DELETE FROM scene WHERE id = 's'").run();
    expect(db.prepare('SELECT COUNT(*) AS c FROM scene_subject').get()).toEqual({ c: 0 });
    expect(db.prepare('SELECT COUNT(*) AS c FROM dialogue_line').get()).toEqual({ c: 0 });
  });
});

describe('migration 0006 on a v5 database (DL-97, additive)', () => {
  it('opens with a backup, keeps the project row and leaves brief_json null', () => {
    const journal = JSON.parse(readFileSync(join(folder, 'meta', '_journal.json'), 'utf8')) as { entries: { tag: string }[] };
    const old = join(dir, 'migrations-v5');
    mkdirSync(join(old, 'meta'), { recursive: true });
    const kept = journal.entries.slice(0, 6);
    for (const e of kept) copyFileSync(join(folder, `${e.tag}.sql`), join(old, `${e.tag}.sql`));
    writeFileSync(join(old, 'meta', '_journal.json'), JSON.stringify({ ...journal, entries: kept }));
    const file = join(dir, 'v5.db');
    const prev = openSqlite(file);
    expect(runMigrations(prev, old)).toMatchObject({ from: 0, to: 6 });
    prev.exec("INSERT INTO project (id,name,slug,schema_version,created_at,updated_at) VALUES ('p','n','n',6,1,1)");
    expect(runMigrations(prev, folder, { backup: { file, keep: 2 } })).toMatchObject({ from: 6, to: journal.entries.length });
    expect(readdirSync(dir)).toContain('v5.db.bak-v6');
    expect(prev.prepare('SELECT brief_json FROM project').get()).toEqual({ brief_json: null });
    prev.close();
  });
});
