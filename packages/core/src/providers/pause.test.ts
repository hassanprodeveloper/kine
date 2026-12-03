// Per-provider pause is derived from, and persisted through, the saved key's status (PV4).
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createCredentialsRepo } from '../app/credentials';
import { openAppDb, type AppDb } from '../app/db';
import { EventLog } from '../events/log';
import { MemoryEventStore } from '../events/memory-store';
import { createProviderPauses, pausingCode } from './pause';

let dir: string;
let db: AppDb;
const paths = () => ({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../migrations') });
beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'kine-pause-'))));
afterEach(() => {
  db?.close();
  rmSync(dir, { recursive: true, force: true });
});

const make = () => {
  const credentials = createCredentialsRepo(db);
  const events = new EventLog(new MemoryEventStore(), { clock: { now: () => 9 } });
  const seen: string[] = [];
  events.on('provider.status', (e) => void seen.push(JSON.stringify(e.data)));
  return { credentials, seen, pauses: createProviderPauses({ credentials, events, run: (fn) => db.sqlite.transaction(fn)() }) };
};

describe('provider pause set', () => {
  it('quota and auth codes pause; permission_denied and others do not', () => {
    expect(pausingCode('quota_exhausted')).toBe('quota_exhausted');
    expect(pausingCode('auth_invalid')).toBe('auth_invalid');
    expect(pausingCode('permission_denied')).toBeNull();
    expect(pausingCode('rate_limited')).toBeNull();
  });

  it('pauses one provider, announces it once, and survives close and reopen', () => {
    db = openAppDb(paths());
    let m = make();
    m.credentials.save('byteplus', 'api_key', Buffer.from('c'), 'ef12');
    m.credentials.save('kling', 'api_key', Buffer.from('c'), 'ab12');
    m.credentials.setStatus('byteplus', 'api_key', 'valid', 1);
    expect(m.pauses.isPaused('byteplus')).toBe(false);
    m.pauses.pause('byteplus', 'quota_exhausted', 7);
    m.pauses.pause('byteplus', 'quota_exhausted', 8); // idempotent
    expect(m.pauses.isPaused('byteplus')).toBe(true);
    expect(m.pauses.isPaused('kling')).toBe(false);
    expect(m.seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'paused', reason: 'quota_exhausted' })]);
    db.close();
    db = openAppDb(paths());
    m = make();
    expect(m.pauses.isPaused('byteplus')).toBe(true);
    m.credentials.setStatus('byteplus', 'api_key', 'valid', 9);
    expect(m.pauses.isPaused('byteplus')).toBe(false);
  });

  it('a provider without a saved key is never paused', () => {
    db = openAppDb(paths());
    const m = make();
    m.pauses.pause('byteplus', 'auth_invalid', 1);
    expect(m.pauses.isPaused('byteplus')).toBe(false);
    expect(m.seen).toEqual([]);
  });
});

describe('disk-full pause flag', () => {
  it('is true only while the tracker pause reason is disk_full', async () => {
    const { isDiskFull, isOffline } = await import('./pause');
    const eng = (r: string | null) => ({ get: () => ({ stats: () => ({ pauseReason: r }) }) }) as never;
    expect(isDiskFull(eng('disk_full'))).toBe(true);
    expect(isDiskFull(eng('offline'))).toBe(false);
    expect(isOffline(eng('disk_full'))).toBe(false);
  });
});
