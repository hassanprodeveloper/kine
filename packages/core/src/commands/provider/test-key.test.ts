import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { errors, MockAgent } from 'undici';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { createCredentialsRepo, type CredentialsRepo } from '../../app/credentials';
import { KineErrorException } from '../../errors';
import { EventLog } from '../../events/log';
import { MemoryEventStore } from '../../events/memory-store';
import type { EngineContext } from '../../modules';
import { createBytePlusClient } from '../../providers/byteplus/client';
import { command } from './test-key';

const KEY = 'placeholder-key-do-not-leak-1234';
const NOW = 1_700_000_000_000;

let dir: string;
let db: AppDb;
let repo: CredentialsRepo;
let log: EventLog;
let agent: MockAgent;
let seen: string[];

function ctx(): Parameters<typeof command.handle>[0] {
  const client = createBytePlusClient({
    secrets: { get: async (p, k) => (repo.get(p, k) === null ? null : KEY) },
    dispatcher: agent,
  });
  const services: Record<string, unknown> = {
    byteplus: client,
    credentials: repo,
    appEvents: log,
    appDb: db,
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
  log.on('provider.status', (e) => void seen.push(JSON.stringify(e.data)));
  agent = new MockAgent();
  agent.disableNetConnect();
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('provider.testKey', () => {
  it('200 -> valid, status + tested_at stored, provider.status ok emitted', async () => {
    models().reply(200, { data: [] });
    const out = await command.handle(ctx(), { provider: 'byteplus' });
    expect(out).toEqual({ status: 'valid', testedAt: NOW });
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'valid', testedAt: NOW });
    expect(seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'ok', reason: null })]);
  });

  it('401 -> invalid, provider.status paused (auth_invalid)', async () => {
    models().reply(401, { error: { code: 'AuthenticationError', message: 'm' } });
    expect(await command.handle(ctx(), { provider: 'byteplus' })).toEqual({ status: 'invalid', testedAt: NOW });
    expect(repo.get('byteplus', 'api_key')?.status).toBe('invalid');
    expect(seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'paused', reason: 'auth_invalid' })]);
  });

  it('403 AccountOverdueError -> quota, provider.status paused (quota_exhausted)', async () => {
    models().reply(403, { error: { code: 'AccountOverdueError', message: 'm' } });
    expect(await command.handle(ctx(), { provider: 'byteplus' })).toEqual({ status: 'quota', testedAt: NOW });
    expect(seen).toEqual([JSON.stringify({ provider: 'byteplus', state: 'paused', reason: 'quota_exhausted' })]);
  });

  it('a changed key is tested, not the cached one', async () => {
    models().reply(200, { data: [] });
    const c = ctx();
    await command.handle(c, { provider: 'byteplus' });
    repo.save('byteplus', 'api_key', Buffer.from('c2'), 'zz99'); // resets to untested
    models().reply(401, { error: { code: 'AuthenticationError', message: 'm' } });
    expect((await command.handle(c, { provider: 'byteplus' })).status).toBe('invalid');
  });

  it('never leaks the key into results, events or stored rows', async () => {
    models().reply(200, { data: [] });
    const out = await command.handle(ctx(), { provider: 'byteplus' });
    expect(JSON.stringify([out, seen, repo.list()])).not.toContain(KEY);
  });

  it('transport and non-quota failures throw a coded error and leave the status untouched', async () => {
    models().reply(403, { error: { code: 'AccessDenied', message: 'm' } });
    await expect(command.handle(ctx(), { provider: 'byteplus' })).rejects.toMatchObject({ kine: { code: 'permission_denied' } });
    models().replyWithError(new errors.ConnectTimeoutError());
    await expect(command.handle(ctx(), { provider: 'byteplus' })).rejects.toMatchObject({ kine: { code: 'network_unreachable' } });
    models().reply(429, {});
    await expect(command.handle(ctx(), { provider: 'byteplus' })).rejects.toMatchObject({ kine: { code: 'rate_limited' } });
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'untested', testedAt: null });
    expect(seen).toEqual([]);
  });

  it('no saved key -> auth_invalid without any request', async () => {
    repo.remove('byteplus', 'api_key');
    const e = await Promise.resolve(command.handle(ctx(), { provider: 'byteplus' })).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(KineErrorException);
    expect((e as KineErrorException).kine.code).toBe('auth_invalid');
  });

  it('unknown provider -> invalid_request', async () => {
    await expect(command.handle(ctx(), { provider: 'nope' })).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
  });

  it('a key removed while the test is in flight -> invalid_request "No key saved", nothing emitted', async () => {
    models().reply(200, () => {
      repo.remove('byteplus', 'api_key');
      return { data: [] };
    });
    await expect(command.handle(ctx(), { provider: 'byteplus' })).rejects.toMatchObject({
      kine: { code: 'invalid_request', message: 'No key saved' },
    });
    expect(seen).toEqual([]);
  });
});
