import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../db/migrate';
import { openSqlite, type SqliteDb } from '../db/sqlite';
import { stylePolicyOf } from './style-policy';

const migrations = resolve(__dirname, '../../../../migrations');
let dir: string;
let db: SqliteDb;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-sp-'));
  db = openSqlite(join(dir, 'p.db'));
  runMigrations(db, join(migrations, 'project'));
  db.prepare("INSERT INTO project (id, name, slug, schema_version, created_at, updated_at) VALUES ('p','P','p',1,1,1)").run();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('stylePolicyOf (SL-07)', () => {
  it('a new film has both switches on', () => {
    expect(stylePolicyOf(db)).toEqual({ inAssetImages: true, inVideoPrompts: true });
  });
  it('reads the stored flags', () => {
    db.prepare('UPDATE project SET style_policy_json = ?').run('{"inAssetImages":false,"inVideoPrompts":true}');
    expect(stylePolicyOf(db)).toEqual({ inAssetImages: false, inVideoPrompts: true });
  });
  it.each(['not json', '{"inAssetImages":1}', '[]', ''])('corrupt JSON %j reads as both on', (bad) => {
    db.prepare('UPDATE project SET style_policy_json = ?').run(bad);
    expect(stylePolicyOf(db)).toEqual({ inAssetImages: true, inVideoPrompts: true });
  });
  it('no project row reads as both on', () => {
    db.prepare('DELETE FROM project').run();
    expect(stylePolicyOf(db)).toEqual({ inAssetImages: true, inVideoPrompts: true });
  });
});
