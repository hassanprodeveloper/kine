import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { errors, MockAgent } from 'undici';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openAppDb, type AppDb } from '../../app/db';
import { createCredentialsRepo, type CredentialsRepo } from '../../app/credentials';
import { createSettingsRepo } from '../../app/settings';
import { KineErrorException } from '../../errors';
import { EventLog } from '../../events/log';
import { MemoryEventStore } from '../../events/memory-store';
import type { EngineContext } from '../../modules';
import { createBytePlusClient } from '../../providers/byteplus/client';
import { createControlPlaneClient } from '../../providers/byteplus/control-plane';
import { command } from './test-key';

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
    expect(await command.handle(c, { provider: 'byteplus' })).toMatchObject({ status: 'invalid' });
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

describe('provider.testKey kind: access_key (Q-2-53)', () => {
  const control = () => agent.get('https://ark.ap-southeast-1.byteplusapi.com').intercept({ path: /^\/\?Action=ListAssetGroups&Version=2024-01-01$/, method: 'POST' });
  const access = { provider: 'byteplus', kind: 'access_key' as const };
  beforeEach(() => {
    repo.save('byteplus', 'access_key', Buffer.from('a'), 'ak01');
    repo.save('byteplus', 'secret_key', Buffer.from('s'), 'sk02');
  });

  it('2xx -> valid, status + tested_at stored on both rows, api_key row untouched, no provider.status event', async () => {
    control().reply(200, { Result: {} });
    expect(await command.handle(ctx(), access)).toEqual({ status: 'valid', testedAt: NOW });
    expect(repo.get('byteplus', 'access_key')).toMatchObject({ status: 'valid', testedAt: NOW });
    expect(repo.get('byteplus', 'secret_key')).toMatchObject({ status: 'valid', testedAt: NOW });
    expect(repo.get('byteplus', 'api_key')).toMatchObject({ status: 'untested', testedAt: null });
    expect(seen).toEqual([]);
  });

  it('tests access with the ProjectName app setting (default, then a changed value)', async () => {
    const bodies: unknown[] = [];
    const capture = () =>
      control().reply(200, (o) => {
        bodies.push(JSON.parse(String(o.body)));
        return { Result: {} };
      });
    capture();
    await command.handle(ctx(), access);
    createSettingsRepo(db).set('provider.byteplus.assetProjectName', 'proj-z');
    capture();
    await command.handle(ctx(), access);
    expect(bodies).toEqual([
      { Filter: { GroupType: 'AIGC' }, ProjectName: 'default' },
      { Filter: { GroupType: 'AIGC' }, ProjectName: 'proj-z' },
    ]);
  });

  it('403 -> invalid with reason permission_denied on both rows', async () => {
    control().reply(403, { error: { code: 'AccessDenied', message: 'm' } });
    expect(await command.handle(ctx(), access)).toEqual({ status: 'invalid', testedAt: NOW, reason: 'permission_denied' });
    expect(repo.get('byteplus', 'access_key')?.status).toBe('invalid');
    expect(repo.get('byteplus', 'secret_key')?.status).toBe('invalid');
  });

  it('401 -> invalid with reason auth_invalid', async () => {
    control().reply(401, { error: { code: 'AuthenticationError', message: 'm' } });
    expect(await command.handle(ctx(), access)).toMatchObject({ status: 'invalid', reason: 'auth_invalid' });
  });

  it('either key missing -> auth_invalid without any request', async () => {
    repo.remove('byteplus', 'secret_key');
    await expect(command.handle(ctx(), access)).rejects.toMatchObject({ kine: { code: 'auth_invalid' } });
    repo.save('byteplus', 'secret_key', Buffer.from('s'), 'sk02');
    repo.remove('byteplus', 'access_key');
    await expect(command.handle(ctx(), access)).rejects.toMatchObject({ kine: { code: 'auth_invalid' } });
  });

  it('transport and server failures throw and leave the status untouched', async () => {
    control().reply(500, { error: { code: 'InternalError', message: 'm' } });
    await expect(command.handle(ctx(), access)).rejects.toMatchObject({ kine: { code: 'provider_error' } });
    control().replyWithError(new errors.ConnectTimeoutError());
    await expect(command.handle(ctx(), access)).rejects.toMatchObject({ kine: { code: 'timeout' } });
    expect(repo.get('byteplus', 'access_key')).toMatchObject({ status: 'untested', testedAt: null });
  });

  it('a key removed while the test is in flight -> invalid_request, nothing stored', async () => {
    control().reply(200, () => {
      repo.remove('byteplus', 'secret_key');
      return { Result: {} };
    });
    await expect(command.handle(ctx(), access)).rejects.toMatchObject({ kine: { code: 'invalid_request' } });
    expect(repo.get('byteplus', 'access_key')?.status).toBe('untested');
  });

  it('never leaks AK/SK into results, events or stored rows', async () => {
    control().reply(200, { Result: {} });
    const out = await command.handle(ctx(), access);
    expect(JSON.stringify([out, seen, repo.list()])).not.toMatch(/placeholder/);
  });

  it('kind api_key and an omitted kind behave as before', async () => {
    models().reply(200, { data: [] });
    expect(await command.handle(ctx(), { provider: 'byteplus', kind: 'api_key' })).toMatchObject({ status: 'valid' });
  });
});
