import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { MockAgent } from 'undici';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { createCredentialsRepo, type CredentialsRepo } from '../../app/credentials';
import { createSettingsRepo } from '../../app/settings';
import { EventLog } from '../../events/log';
import { MemoryEventStore } from '../../events/memory-store';
import type { EngineContext } from '../../modules';
import { createBytePlusClient } from '../../providers/byteplus/client';
import { createControlPlaneClient } from '../../providers/byteplus/control-plane';
import { command } from './resume';

const KEY = 'placeholder-key-do-not-leak-1234';
const AK = 'AK-placeholder-0001';
const SK = 'SK-placeholder-0002';
const NOW = 1_700_000_000_000;

let dir: string;
let db: AppDb;
let repo: CredentialsRepo;
let log: EventLog;
let agent: MockAgent;
let seen: string[];
let offline = false;
let released: string[] = [];

function ctx(): Parameters<typeof command.handle>[0] {
  const client = createBytePlusClient({
    secrets: { get: async (p, k) => (repo.get(p, k) === null ? null : KEY) },
    dispatcher: agent,
  });
  const services: Record<string, unknown> = {
    byteplus: client,
    byteplusControlPlane: createControlPlaneClient({
      secrets: { get: async (p, k) => (repo.get(p, k) === null ? null : k === 'access_key' ? AK : SK) },
      dispatcher: agent,
    }),
    credentials: repo,
    appEvents: log,
    appDb: db,
    settings: createSettingsRepo(db),
    tracker: { stats: () => ({ pauseReason: offline ? 'offline' : null }), releaseProvider: (p: string) => (released.push(p), 3) },
  };
  const engine = { get: (k: string) => services[k] } as unknown as EngineContext;
  return { client: { id: 'c', permissions: ['*'] }, commandId: 'cmd-1', now: NOW, engine };
}
const models = () =>
  agent.get('https://ark.ap-southeast.bytepluses.com').intercept({ path: '/api/v3/models', method: 'GET' });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kine-testkey-'));
  db = openAppDb({ userData: dir, projectsRoot: dir, resources: dir, temp: dir, migrations: resolve(__dirname, '../../../../../migrations') });
  repo = createCredentialsRepo(db);
  repo.save('byteplus', 'api_key', Buffer.from('c'), 'ef12');
  log = new EventLog(new MemoryEventStore(), { clock: { now: () => NOW } });
  seen = [];
  offline = false;
  released = [];
  log.on('provider.status', (e) => void seen.push(JSON.stringify(e.data)));
  agent = new MockAgent();
  agent.disableNetConnect();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

import { command as testKey } from './test-key';
import { command as testAndSave } from './test-and-save';

describe('provider.resume (PV4, PV6)', () => {
  it('valid key: status valid, provider.status ok, waiting attempts released', async () => {
    repo.setStatus('byteplus', 'api_key', 'quota', 1);
    models().reply(200, { data: [] });
    expect(await command.handle(ctx(), { provider: 'byteplus' })).toEqual({ status: 'valid', testedAt: NOW, released: 3 });
    expect(released).toEqual(['byteplus']);
    expect(repo.get('byteplus', 'api_key')?.status).toBe('valid');
    expect(seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'ok', reason: null })]);
  });

  it('invalid key keeps the pause and releases nothing', async () => {
    repo.setStatus('byteplus', 'api_key', 'invalid', 1);
    models().reply(401, { error: { code: 'AuthenticationError', message: 'm' } });
    expect(await command.handle(ctx(), { provider: 'byteplus' })).toEqual({ status: 'invalid', testedAt: NOW, released: 0 });
    expect(released).toEqual([]);
    expect(repo.get('byteplus', 'api_key')?.status).toBe('invalid');
  });

  it('offline: every key test returns paused offline, makes no request and changes no stored status', async () => {
    repo.setStatus('byteplus', 'api_key', 'quota', 5);
    offline = true; // the MockAgent has no interceptor and net connect is disabled: a request would throw
    expect(await command.handle(ctx(), { provider: 'byteplus' })).toEqual({ paused: 'offline' });
    expect(await testKey.handle(ctx(), { provider: 'byteplus' })).toEqual({ paused: 'offline' });
    expect(await testKey.handle(ctx(), { provider: 'byteplus', kind: 'access_key' })).toEqual({ paused: 'offline' });
    expect(await testAndSave.handle(ctx(), { provider: 'byteplus', value: 'k-placeholder-0000' })).toEqual({ paused: 'offline' });
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'quota', testedAt: 5 });
    expect(released).toEqual([]);
    expect(seen).toEqual([]);
  });
});
