import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from './db';
import { createCredentialsRepo, type CredentialsRepo } from './credentials';

let dir: string;
let db: AppDb;
let repo: CredentialsRepo;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-cred-'));
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../migrations') });
  repo = createCredentialsRepo(db);
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('CredentialsRepo', () => {
  it('upserts a row as untested and returns it with its ciphertext', () => {
    repo.save('byteplus', 'api_key', Buffer.from('c1'), 'abcd');
    repo.save('byteplus', 'api_key', Buffer.from('c2'), 'wxyz');
    const row = repo.get('byteplus', 'api_key');
    expect(row?.ciphertext.toString()).toBe('c2');
    expect(row).toMatchObject({ last4: 'wxyz', status: 'untested', testedAt: null });
  });

  it('list() exposes metadata only, never ciphertext', () => {
    repo.save('byteplus', 'api_key', Buffer.from('c1'), 'abcd');
    const rows = repo.list();
    expect(rows).toEqual([{ provider: 'byteplus', kind: 'api_key', last4: 'abcd', status: 'untested', testedAt: null }]);
    expect(JSON.stringify(rows)).not.toContain('ciphertext');
  });

  it('stores no last4 as null (column is NOT NULL, empty string internally)', () => {
    repo.save('byteplus', 'api_key', Buffer.from('c1'), null);
    expect(repo.get('byteplus', 'api_key')?.last4).toBeNull();
    expect(repo.list()[0]?.last4).toBeNull();
  });

  it('updates ciphertext without touching status and removes rows', () => {
    repo.save('byteplus', 'api_key', Buffer.from('c1'), 'abcd');
    repo.setStatus('byteplus', 'api_key', 'valid', 99);
    repo.updateCiphertext('byteplus', 'api_key', Buffer.from('c9'));
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'valid', testedAt: 99 });
    expect(repo.get('byteplus', 'api_key')?.ciphertext.toString()).toBe('c9');
    repo.remove('byteplus', 'api_key');
    expect(repo.get('byteplus', 'api_key')).toBeNull();
  });
});
