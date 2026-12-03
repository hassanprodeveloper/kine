// Migration 0009 (S20-T02, DL-99 (1)): additive `issue` table with checks and a take_id index; existing rows are kept.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openProjectDb } from './db';
import { REAL_PROJECT_MIGRATIONS } from './__fixtures__/v2-db';

let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-m0009-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('creates issue with its checks and the take_id index', () => {
  const p = openProjectDb(dir, { migrationsFolder: REAL_PROJECT_MIGRATIONS });
  try {
    p.sqlite.exec(`
      INSERT INTO node (id,type,canvas,ref_id,idem_key,state,created_at,updated_at) VALUES ('n1','shots','root',NULL,'k1','ready',1,1);
      INSERT INTO card (id,node_id,kind) VALUES ('c1','n1','studio');
      INSERT INTO take (id,card_id,number,kind,request_json,status,created_at) VALUES ('t1','c1',1,'standard','{}','ready',1);
    `);
    const ins = (cat: string | null, sev: string | null, cause: string | null, src: string) =>
      p.sqlite
        .prepare("INSERT INTO issue (id,take_id,card_kind,category,severity,likely_cause,source,created_at) VALUES (lower(hex(randomblob(4))),'t1','studio',?,?,?,?,1)")
        .run(cat, sev, cause, src);
    expect(() => ins(null, null, null, 'user')).not.toThrow();
    expect(() => ins('composition', 'high', 'prompt', 'inspect')).not.toThrow();
    expect(() => ins('bogus', null, null, 'user')).toThrow();
    expect(() => ins(null, 'urgent', null, 'user')).toThrow();
    expect(() => ins(null, null, 'luck', 'user')).toThrow();
    expect(() => ins(null, null, null, 'robot')).toThrow();
    expect(() => p.sqlite.prepare("INSERT INTO issue (id,take_id,card_kind,source,created_at) VALUES ('x','nope','studio','user',1)").run()).toThrow();
    const idx = p.sqlite.prepare("SELECT name FROM pragma_index_list('issue')").all() as { name: string }[];
    expect(idx.map((i) => i.name)).toContain('issue_take_idx');
  } finally {
    p.close();
  }
});
