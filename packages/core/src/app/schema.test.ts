import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite } from '../db/sqlite';

const folder = resolve(__dirname, '../../../../migrations/app');
let dir: string;
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-schema-'))));
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const expected: Record<string, string[]> = {
  projects: ['id', 'name', 'abs_path', 'last_opened_at', 'thumbnail_rel', 'progress_json', 'paused_reason', 'missing', 'kind'],
  credentials: ['provider', 'kind', 'ciphertext', 'last4', 'status', 'tested_at'],
  settings: ['key', 'value_json'],
  event: ['seq', 'ts', 'type', 'entity_id', 'payload_json', 'command_id'],
  command_log: ['command_id', 'client_id', 'type', 'received_at', 'result_json'],
};

it('migration creates every app.db table with every column (Q-1-17)', () => {
  const db = openSqlite(join(dir, 'a.db'));
  runMigrations(db, folder);
  for (const [t, cols] of Object.entries(expected)) {
    const info = db.pragma(`table_info(${t})`) as { name: string; pk: number }[];
    expect(info.map((c) => c.name)).toEqual(cols);
  }
  const cred = db.pragma('table_info(credentials)') as { name: string; pk: number }[];
  expect(cred.filter((c) => c.pk > 0).map((c) => c.name)).toEqual(['provider', 'kind']);
  const names = (db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name);
  expect(names).not.toContain('kv');
  const ev = db.prepare("SELECT sql FROM sqlite_master WHERE name='event'").get() as { sql: string };
  expect(ev.sql).toMatch(/AUTOINCREMENT/);
  db.close();
});
